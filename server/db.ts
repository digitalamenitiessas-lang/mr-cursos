// Conexión a PostgreSQL y migraciones (db/migraciones/*.sql, en orden, una sola vez cada una).

import pg from 'pg';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { config } from './config';

// Las fechas (tipo date) llegan como texto AAAA-MM-DD: sin corrimientos por zona horaria.
pg.types.setTypeParser(1082, (v: string) => v);

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });

pool.on('error', (e) => console.error('[db] error en conexión inactiva:', e.message));

export async function q<T extends pg.QueryResultRow = any>(texto: string, valores: unknown[] = []): Promise<T[]> {
  const r = await pool.query<T>(texto, valores as any[]);
  return r.rows;
}

export async function q1<T extends pg.QueryResultRow = any>(texto: string, valores: unknown[] = []): Promise<T | null> {
  const filas = await q<T>(texto, valores);
  return filas[0] ?? null;
}

/** Ejecuta fn dentro de una transacción; si tira error, deshace todo. */
export async function transaccion<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const cliente = await pool.connect();
  try {
    await cliente.query('begin');
    const r = await fn(cliente);
    await cliente.query('commit');
    return r;
  } catch (e) {
    await cliente.query('rollback').catch(() => {});
    throw e;
  } finally {
    cliente.release();
  }
}

function carpetaMigraciones(): string {
  const aqui = path.dirname(fileURLToPath(import.meta.url));
  // Desarrollo: server/ → ../db/migraciones. Compilado: dist-server/ → ./migraciones.
  const candidatas = [path.join(aqui, 'migraciones'), path.join(aqui, '..', 'db', 'migraciones')];
  const hallada = candidatas.find((c) => existsSync(c));
  if (!hallada) throw new Error('No encuentro la carpeta de migraciones');
  return hallada;
}

export async function migrar(): Promise<void> {
  const cliente = await pool.connect();
  try {
    // Candado: si arrancan dos procesos a la vez, migra uno solo.
    await cliente.query('select pg_advisory_lock(727001)');
    await cliente.query(
      'create table if not exists _migraciones (nombre text primary key, aplicada_at timestamptz not null default now())',
    );
    const hechas = new Set((await cliente.query('select nombre from _migraciones')).rows.map((f) => f.nombre));
    const carpeta = carpetaMigraciones();
    const archivos = readdirSync(carpeta).filter((a) => a.endsWith('.sql')).sort();
    for (const archivo of archivos) {
      if (hechas.has(archivo)) continue;
      const sql = readFileSync(path.join(carpeta, archivo), 'utf8');
      await cliente.query('begin');
      try {
        await cliente.query(sql);
        await cliente.query('insert into _migraciones (nombre) values ($1)', [archivo]);
        await cliente.query('commit');
        console.log(`[db] migración aplicada: ${archivo}`);
      } catch (e) {
        await cliente.query('rollback');
        throw new Error(`Falló la migración ${archivo}: ${(e as Error).message}`);
      }
    }
  } finally {
    await cliente.query('select pg_advisory_unlock(727001)').catch(() => {});
    cliente.release();
  }
}

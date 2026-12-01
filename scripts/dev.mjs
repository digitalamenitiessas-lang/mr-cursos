// npm run dev — levanta todo lo necesario en esta máquina:
//   1. PostgreSQL 17 embebido (datos en .datos-locales/pg, no hace falta instalar nada)
//   2. el servidor de la API con recarga automática (puerto 3170)
//   3. Vite con el frontend (http://localhost:5180)
// Las claves opcionales (Stripe, Mercado Pago, OpenRouter, Resend) se leen de .env.local.

import EmbeddedPostgres from 'embedded-postgres';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUERTO_PG = 54329;
const soloBase = process.argv.includes('--solo-base');

function leerEnv(archivo) {
  const ruta = path.join(raiz, archivo);
  if (!existsSync(ruta)) return {};
  const salida = {};
  for (const linea of readFileSync(ruta, 'utf8').split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !linea.trim().startsWith('#')) salida[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return salida;
}

const carpetaPg = path.join(raiz, '.datos-locales', 'pg');
const pg = new EmbeddedPostgres({
  databaseDir: carpetaPg,
  user: 'mr_cursos',
  password: 'local',
  port: PUERTO_PG,
  persistent: true,
  onLog: () => {},
  onError: (e) => { const t = String(e?.message ?? e); if (/FATAL|PANIC/.test(t)) console.error('[postgres]', t.trim()); },
});

// Si quedó corriendo de una sesión anterior (en Windows pasa al cerrar la terminal de golpe), se reutiliza.
const puertoOcupado = await new Promise((resolver) => {
  const s = net.connect(PUERTO_PG, '127.0.0.1');
  s.once('connect', () => { s.destroy(); resolver(true); });
  s.once('error', () => resolver(false));
});
let pgPropio = false;
if (puertoOcupado) {
  console.log(`[dev] PostgreSQL ya estaba corriendo en el puerto ${PUERTO_PG}: lo reutilizo`);
} else {
  if (!existsSync(path.join(carpetaPg, 'PG_VERSION'))) {
    console.log('[dev] creando la base local (solo la primera vez)…');
    await pg.initialise();
  }
  await pg.start();
  pgPropio = true;
  try { await pg.createDatabase('mr_cursos'); } catch { /* ya existe */ }
  console.log(`[dev] PostgreSQL embebido en el puerto ${PUERTO_PG}`);
}

const entorno = {
  ...process.env,
  APP_URL: 'http://localhost:5180',
  PORT: '3170',
  ADMIN_EMAIL: 'admin@cursos.test',
  ADMIN_PASSWORD: 'admin-local-1234',
  PAGOS_SIMULADOS: '1',
  ACCESO_DEMO: '1',
  SEMBRAR_DEMO: '1',
  ...leerEnv('.env.local'),
  DATABASE_URL: `postgres://mr_cursos:local@127.0.0.1:${PUERTO_PG}/mr_cursos`,
  NODE_ENV: 'development',
};

const hijos = [];
function lanzar(nombre, args) {
  const hijo = spawn(process.execPath, args, { cwd: raiz, env: entorno, stdio: ['ignore', 'inherit', 'inherit'] }); // sin stdin: Vite se cuelga si hereda uno cerrado
  hijo.on('exit', (codigo) => { if (!cerrando) { console.error(`[dev] ${nombre} terminó (código ${codigo})`); void cerrar(1); } });
  hijos.push(hijo);
}

let cerrando = false;
async function cerrar(codigo = 0) {
  if (cerrando) return;
  cerrando = true;
  for (const h of hijos) h.kill();
  if (pgPropio) await pg.stop().catch(() => {});
  process.exit(codigo);
}
process.on('SIGINT', () => void cerrar());
process.on('SIGTERM', () => void cerrar());

lanzar('servidor', [path.join(raiz, 'node_modules/tsx/dist/cli.mjs'), 'watch', '--clear-screen=false', 'server/index.ts']);
if (!soloBase) lanzar('vite', [path.join(raiz, 'node_modules/vite/bin/vite.js')]);

console.log('[dev] administrador local: admin@cursos.test / admin-local-1234');

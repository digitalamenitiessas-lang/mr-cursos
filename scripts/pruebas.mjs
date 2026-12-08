// npm test — corre la prueba de punta a punta sobre una base y un servidor descartables.
//   1. PostgreSQL embebido en una carpeta temporal y un puerto libre (no toca .datos-locales)
//   2. el servidor de la API con los datos de ejemplo, sin claves reales: no manda correos ni gasta IA
//   3. scripts/prueba-e2e.mjs contra ese servidor
// Al terminar borra todo. Sale con código 1 si alguna prueba falla (el deploy se frena).

import EmbeddedPostgres from 'embedded-postgres';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const puertoLibre = () => new Promise((resolver, rechazar) => {
  const s = net.createServer();
  s.once('error', rechazar);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolver(port)); });
});

const tmp = await mkdtemp(path.join(os.tmpdir(), 'mr-cursos-pruebas-'));
const archivosDir = path.join(tmp, 'archivos');
await mkdir(archivosDir, { recursive: true });
const puertoPg = await puertoLibre();
const puertoApi = await puertoLibre();
const databaseUrl = `postgres://mr_cursos:prueba@127.0.0.1:${puertoPg}/mr_cursos`;

const pg = new EmbeddedPostgres({
  databaseDir: path.join(tmp, 'pg'), user: 'mr_cursos', password: 'prueba', port: puertoPg, persistent: false, onLog: () => {},
});

let servidor = null;
let registro = '';
let codigo = 1;
try {
  process.stdout.write('› base temporal… ');
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('mr_cursos');
  console.log('lista');

  // Entorno mínimo a propósito: no se hereda .env.local ni ninguna clave de servicios pagos.
  const entorno = {
    PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
    NODE_ENV: 'development', APP_URL: 'http://localhost:5180', PORT: String(puertoApi), HOST: '127.0.0.1',
    DATABASE_URL: databaseUrl, ARCHIVOS_DIR: archivosDir,
    ADMIN_EMAIL: 'admin@cursos.test', ADMIN_PASSWORD: 'admin-local-1234',
    PAGOS_SIMULADOS: '1', ACCESO_DEMO: '1', SEMBRAR_DEMO: '1',
  };
  process.stdout.write('› servidor… ');
  servidor = spawn(process.execPath, [path.join(raiz, 'node_modules/tsx/dist/cli.mjs'), 'server/index.ts'], {
    cwd: raiz, env: entorno, stdio: ['ignore', 'pipe', 'pipe'],
  });
  servidor.stdout.on('data', (d) => { registro += d; });
  servidor.stderr.on('data', (d) => { registro += d; });

  const base = `http://127.0.0.1:${puertoApi}`;
  const hasta = Date.now() + 60_000;
  for (;;) {
    if (servidor.exitCode !== null) throw new Error('el servidor no arrancó');
    const listo = await fetch(base + '/api/health').then((r) => r.ok, () => false);
    if (listo) break;
    if (Date.now() > hasta) throw new Error('el servidor no respondió en 60 s');
    await new Promise((r) => setTimeout(r, 300));
  }
  console.log('listo\n');

  const prueba = spawn(process.execPath, [path.join(raiz, 'scripts/prueba-e2e.mjs')], {
    cwd: raiz, stdio: 'inherit',
    env: { ...process.env, API_URL: base, PRUEBA_DATABASE_URL: databaseUrl, PRUEBA_ARCHIVOS_DIR: archivosDir },
  });
  codigo = await new Promise((resolver) => prueba.on('exit', (c) => resolver(c ?? 1)));
} catch (e) {
  console.error(`\n✗ ${e.message}`);
  codigo = 1;
} finally {
  if (codigo !== 0 && registro) console.error(`\n--- salida del servidor (últimas líneas) ---\n${registro.split('\n').slice(-40).join('\n')}`);
  servidor?.kill();
  await pg.stop().catch(() => {});
  await rm(tmp, { recursive: true, force: true }).catch(() => {});
}
process.exit(codigo);

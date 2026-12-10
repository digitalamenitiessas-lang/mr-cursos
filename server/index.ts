// Servidor de la plataforma de cursos. En la VPS, Caddy sirve el estático y manda /api/* acá.
// Se compila a un solo archivo (npm run build:server) y corre como servicio de systemd.

import { createServer } from 'node:http';
import { config, capacidades, PRODUCCION } from './config';
import { migrar, pool, q1 } from './db';
import { atender, ruta } from './http';
import { asegurarAdmin } from './auth';
import './google';
import './cursos';
import './certificados';
import './pagos';
import './ia';
import './admin';
import './legales';
import { iniciarArchivos } from './archivos';
import { iniciarTranscripciones } from './transcripcion';
import './campus';
import './vivo';
import './mailing';
import './pagina';
import { iniciarCostos } from './costos';
import { iniciarRecordatorios } from './alumno';
import { iniciarSellos } from './certificados';
import { sembrarDemo } from './semilla';

ruta('GET', '/api/health', {}, async () => {
  await q1('select 1');
  return { ok: true };
});

async function arrancar() {
  if (!config.databaseUrl) throw new Error('Falta DATABASE_URL');
  if (PRODUCCION && !config.appUrl.startsWith('https://')) throw new Error('En producción APP_URL tiene que ser https');
  await migrar();
  await asegurarAdmin();
  await iniciarArchivos();
  await iniciarTranscripciones();
  iniciarCostos();
  iniciarRecordatorios();
  iniciarSellos();
  if (process.env.SEMBRAR_DEMO === '1') await sembrarDemo();
  if (config.accesoDemo) console.warn('[server] ACCESO_DEMO=1: se puede entrar como administrador o alumno sin contraseña. Apagarlo antes de abrir al público.');

  // Sesiones y enlaces vencidos: limpieza diaria.
  const limpiar = () =>
    pool.query(`delete from sesiones where expira_at < now(); delete from tokens_email where expira_at < now() - interval '7 days'`)
      .catch((e) => console.error('[server] limpieza:', e.message));
  setInterval(limpiar, 24 * 3600_000).unref();

  const servidor = createServer((req, res) => { void atender(req, res); });
  servidor.requestTimeout = 120_000;
  servidor.listen(config.puerto, config.host, () => {
    const c = capacidades();
    console.log(`[server] http://${config.host}:${config.puerto} · sitio ${config.appUrl}`);
    console.log(`[server] Stripe ${c.stripe ? 'sí' : 'no'} · Mercado Pago ${c.mercadopago ? 'sí' : 'no'} · pago simulado ${c.simulado ? 'sí' : 'no'} · IA ${c.ia ? 'sí' : 'no'}`);
  });

  const cerrar = () => {
    servidor.close(() => { void pool.end().then(() => process.exit(0)); });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', cerrar);
  process.on('SIGINT', cerrar);
}

arrancar().catch((e) => {
  console.error('[server] no pudo arrancar:', e);
  process.exit(1);
});

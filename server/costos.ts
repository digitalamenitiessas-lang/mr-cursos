// Costos y consumo de los servicios de la plataforma: pantalla «Costos» del panel y avisos por mail
// cuando algo se acerca a su tope gratis (o al gasto que se fijó).
//
// Topes (planes gratis a diciembre de 2026; se pueden ajustar con variables de entorno):
//   Cloudflare R2   10 GB guardados gratis; después US$ 0,015 por GB por mes. Lo mide el respaldo diario.
//   Groq (Whisper)  plan gratis: 2 h de audio por hora y 8 h por día. Al pasarlo no cobra: frena y la
//                   transcripción espera (ver transcripcion.ts). En plan pago, US$ 0,04 por hora de audio.
//   Resend          plan gratis: 100 correos por día y 3.000 por mes.
//   OpenRouter      pago por uso (tutor, resúmenes, capítulos, preguntas): se avisa al pasar AVISO_IA_USD.
//   VPS             disco libre para videos.

import { readFile, statfs } from 'node:fs/promises';
import path from 'node:path';
import { ruta } from './http';
import { q, q1 } from './db';
import { config } from './config';
import { correoCostos } from './correo';

const GB = 1024 ** 3;
const env = process.env;
const TOPES = {
  r2Bytes: (Number(env.R2_GRATIS_GB) || 10) * GB,
  r2UsdGbMes: 0.015,
  groqSegHora: Number(env.GROQ_SEG_HORA) || 7200,
  groqSegDia: Number(env.GROQ_SEG_DIA) || 28_800,
  resendDia: Number(env.RESEND_DIA) || 100,
  resendMes: Number(env.RESEND_MES) || 3000,
  discoMinimo: 5 * GB,
};
const ZONA = 'America/Argentina/Tucuman';
const HOY = `date_trunc('day', now() at time zone '${ZONA}') at time zone '${ZONA}'`;
const MES = `date_trunc('month', now() at time zone '${ZONA}') at time zone '${ZONA}'`;

async function usoR2() {
  try {
    const d = JSON.parse(await readFile(path.join(path.dirname(path.resolve(config.archivosDir)), 'uso-r2.json'), 'utf8'));
    const bytes = Number(d.tamano?.bytes) || 0;
    return { configurado: !!d.configurado, medido_at: d.fecha ?? null, bytes, objetos: Number(d.tamano?.count) || 0 };
  } catch {
    return { configurado: false, medido_at: null, bytes: 0, objetos: 0 };
  }
}

export async function resumenCostos() {
  const [r2, disco, groq, ia, correos, pagos] = await Promise.all([
    usoR2(),
    statfs(path.resolve(config.archivosDir)).then((s) => s.bavail * s.bsize).catch(() => null),
    q1(`select coalesce(sum(unidades) filter (where created_at >= now() - interval '1 hour'), 0)::float as hora,
               coalesce(sum(unidades) filter (where created_at >= ${HOY}), 0)::float as hoy,
               coalesce(sum(unidades) filter (where created_at >= ${MES}), 0)::float as mes,
               coalesce(sum(costo_usd) filter (where created_at >= ${MES} and servicio = 'groq_audio'), 0)::float as mes_usd_si_pagara,
               coalesce(sum(costo_usd) filter (where created_at >= ${MES} and servicio = 'openai_audio'), 0)::float as mes_usd
          from consumo where servicio in ('groq_audio', 'openai_audio')`),
    q(`select uso, count(*)::int as llamadas, coalesce(sum(costo_usd), 0)::float as usd
         from ia_uso where created_at >= ${MES} and uso <> 'transcripcion' group by uso order by 3 desc`),
    q1(`select count(*) filter (where created_at >= ${HOY})::int as hoy, count(*) filter (where created_at >= ${MES})::int as mes
          from consumo where servicio = 'resend'`),
    q(`select moneda, proveedor, count(*)::int as cantidad, sum(monto_centavos)::bigint as centavos
         from pagos where estado = 'aprobado' and proveedor <> 'simulado' and aprobado_at >= ${MES} group by 1, 2`),
  ]);
  const videos = await q1(`select coalesce(sum(bytes), 0)::bigint as bytes, count(*)::int as n from archivos where estado = 'listo'`);
  const r2Excedente = Math.max(0, r2.bytes - TOPES.r2Bytes);
  const r2Usd = (r2Excedente / GB) * TOPES.r2UsdGbMes;
  const iaUsd = ia.reduce((n, f) => n + Number(f.usd), 0);
  return {
    r2: { ...r2, gratis_bytes: TOPES.r2Bytes, usd_mes: r2Usd },
    vps: { libre_bytes: disco, archivos_bytes: Number(videos.bytes), archivos: videos.n, minimo_bytes: TOPES.discoMinimo },
    groq: { ...groq, tope_hora: TOPES.groqSegHora, tope_dia: TOPES.groqSegDia },
    ia: { usos: ia, usd_mes: iaUsd, aviso_usd: config.avisoIaUsd },
    correos: { ...correos, tope_dia: TOPES.resendDia, tope_mes: TOPES.resendMes },
    ingresos_mes: pagos.map((p) => ({ ...p, centavos: Number(p.centavos) })),
    total_usd_mes: r2Usd + iaUsd + Number(groq.mes_usd),
  };
}

ruta('GET', '/api/admin/costos', { acceso: 'admin' }, async () => ({ costos: await resumenCostos() }));

// ---------------------------------------------------------------------------
// Avisos por mail (cada uno una sola vez por período)
// ---------------------------------------------------------------------------

const gb = (b: number) => `${(b / GB).toFixed(2).replace('.', ',')} GB`;
const horas = (s: number) => `${(s / 3600).toFixed(1).replace('.', ',')} h`;
const usd = (n: number) => `US$ ${n.toFixed(2).replace('.', ',')}`;

async function avisar(clave: string, titulo: string, lineas: string[]) {
  const nueva = await q1(`insert into alertas_costos (clave) values ($1) on conflict do nothing returning clave`, [clave]);
  if (!nueva) return;
  const admins = await q(`select email from usuarios where rol = 'admin' and activo and email not like '%@cursos.demo'`);
  for (const a of admins) await correoCostos(a.email, titulo, lineas);
  console.log(`[costos] aviso «${clave}» a ${admins.length} administradores`);
}

export async function revisarTopes() {
  const c = await resumenCostos();
  const ahora = new Date(new Date().toLocaleString('en-US', { timeZone: ZONA }));
  const mes = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}`;
  const dia = `${mes}-${String(ahora.getDate()).padStart(2, '0')}`;

  if (c.r2.bytes >= c.r2.gratis_bytes) {
    await avisar(`r2-100:${mes}`, 'Cursos: el respaldo pasó los 10 GB gratis de Cloudflare R2', [
      `El respaldo ocupa ${gb(c.r2.bytes)} en R2 (gratis hasta ${gb(c.r2.gratis_bytes)}).`,
      `Desde ahora R2 cobra lo que pasa del tope: unos ${usd(c.r2.usd_mes)} por mes con lo que hay hoy (US$ 0,015 por GB).`,
    ]);
  } else if (c.r2.bytes >= c.r2.gratis_bytes * 0.8) {
    await avisar(`r2-80:${mes}`, 'Cursos: el respaldo está llegando a los 10 GB gratis de R2', [
      `El respaldo ocupa ${gb(c.r2.bytes)} de los ${gb(c.r2.gratis_bytes)} gratis de Cloudflare R2.`,
      'Pasado el tope, R2 cobra US$ 0,015 por GB por mes (10 GB más son unos US$ 0,15).',
    ]);
  }
  if (c.groq.hoy >= c.groq.tope_dia * 0.8) {
    await avisar(`groq-dia:${dia}`, 'Cursos: hoy se usó casi todo el cupo gratis de transcripción', [
      `Hoy se transcribieron ${horas(c.groq.hoy)} de audio de las ${horas(c.groq.tope_dia)} diarias gratis de Groq.`,
      'Si se pasa, no se cobra nada: las transcripciones que falten esperan y siguen solas cuando Groq vuelve a dejar.',
    ]);
  }
  if (c.correos.mes >= c.correos.tope_mes * 0.8) {
    await avisar(`resend-mes:${mes}`, 'Cursos: se usó el 80 % de los correos gratis del mes', [
      `Este mes salieron ${c.correos.mes} correos de los ${c.correos.tope_mes} gratis de Resend.`,
      'Pasado el tope, Resend deja de enviar hasta el mes siguiente (o hay que pasar a un plan pago, desde US$ 20 por mes).',
    ]);
  }
  if (c.correos.hoy >= c.correos.tope_dia * 0.8) {
    await avisar(`resend-dia:${dia}`, 'Cursos: hoy se usó casi todo el cupo diario de correos', [
      `Hoy salieron ${c.correos.hoy} correos de los ${c.correos.tope_dia} diarios gratis de Resend.`,
      'Un aviso masivo a muchos inscriptos puede quedar a medias: conviene mandarlo mañana o pasar a un plan pago.',
    ]);
  }
  if (c.ia.usd_mes >= c.ia.aviso_usd) {
    await avisar(`ia:${mes}`, `Cursos: la IA ya gastó ${usd(c.ia.usd_mes)} este mes`, [
      `El gasto de IA (tutor, resúmenes, capítulos y respuestas) del mes llegó a ${usd(c.ia.usd_mes)}; el aviso está en ${usd(c.ia.aviso_usd)}.`,
      ...c.ia.usos.slice(0, 4).map((u) => `${u.uso}: ${u.llamadas} consultas, ${usd(Number(u.usd))}`),
    ]);
  }
  if (c.vps.libre_bytes != null && c.vps.libre_bytes < c.vps.minimo_bytes) {
    await avisar(`disco:${dia}`, 'Cursos: queda poco espacio en el servidor', [
      `Quedan ${gb(c.vps.libre_bytes)} libres en la VPS. Los videos ocupan ${gb(c.vps.archivos_bytes)}.`,
      'Con menos de 5 GB los videos largos ya no se pueden subir.',
    ]);
  }
  // Resumen del mes anterior, el día 1 a partir de las 9.
  if (ahora.getDate() === 1 && ahora.getHours() >= 9) {
    const r2 = c.r2.configurado ? `Respaldo en R2: ${gb(c.r2.bytes)} de ${gb(c.r2.gratis_bytes)} gratis.` : 'Respaldo en R2: sin configurar.';
    await avisar(`resumen:${mes}`, 'Cursos: costos de la plataforma', [
      'Así arranca el mes (el detalle está en el panel, pestaña Costos):',
      r2,
      `Servidor: ${gb(c.vps.archivos_bytes)} en videos y archivos, ${c.vps.libre_bytes != null ? gb(c.vps.libre_bytes) : '¿?'} libres.`,
      'El gasto de IA, transcripción y correos vuelve a cero con el mes nuevo.',
    ]);
  }
}

/** Revisa cada hora (y al arrancar, a los 2 minutos). */
export function iniciarCostos() {
  const correr = () => void revisarTopes().catch((e) => console.error('[costos]', (e as Error).message));
  setTimeout(correr, 120_000).unref();
  setInterval(correr, 3600_000).unref();
}

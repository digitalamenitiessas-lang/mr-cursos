// Transcripción automática de los videos de las clases.
//
// Cuando un video queda listo: ffmpeg saca el audio (mono, 16 kHz, en tramos de 20 minutos), Whisper lo pasa a
// texto (Groq whisper-large-v3-turbo, unos US$ 0,04 la hora; OpenAI whisper-1 de respaldo) y con eso:
//   - la transcripción de la clase (la usan el tutor, el resumen y las preguntas del examen), salvo que el
//     administrador haya escrito una a mano;
//   - los subtítulos (<id>.vtt) del reproductor;
//   - los capítulos de la clase (la IA les pone título a los cambios de tema).
// Sin GROQ_API_KEY ni OPENAI_API_KEY el video queda «sin_clave» y se transcribe cuando se cargue la clave
// (al reiniciar el servicio o con el botón del panel).

import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from './config';
import { q, q1 } from './db';
import { ruta, ErrorHttp, type CtxUsuario } from './http';
import { correr, despuesDeVideo, DIR_ARCHIVOS, enFila, rutaSubtitulos, rutaVideo } from './archivos';
import { leerJson, pedirIA } from './ia';

const TRAMO_SEG = 1200;

interface Segmento { inicio: number; fin: number; texto: string }

const PROVEEDORES = () => [
  { nombre: 'groq', url: 'https://api.groq.com/openai/v1/audio/transcriptions', clave: config.groqKey, modelo: 'whisper-large-v3-turbo', usdHora: 0.04 },
  { nombre: 'openai', url: 'https://api.openai.com/v1/audio/transcriptions', clave: config.openaiKey, modelo: 'whisper-1', usdHora: 0.36 },
].filter((p) => p.clave);

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function whisper(audio: Buffer, nombre: string, desde: number): Promise<{ segmentos: Segmento[]; modelo: string; usdHora: number }> {
  let ultimo = '';
  for (const p of PROVEEDORES()) {
    // El plan gratis de Groq tiene topes por hora (2 h de audio) y por día (8 h): con un 429 se espera lo que
    // pide Groq (retry-after) y se sigue, hasta unas 3 horas en total.
    let esperado = 0;
    for (let intento = 0; intento < 40; intento++) {
      const form = new FormData();
      form.append('file', new Blob([audio], { type: 'audio/mpeg' }), nombre);
      form.append('model', p.modelo);
      form.append('language', 'es');
      form.append('response_format', 'verbose_json');
      form.append('temperature', '0');
      try {
        const r = await fetch(p.url, { method: 'POST', headers: { Authorization: `Bearer ${p.clave}` }, body: form, signal: AbortSignal.timeout(300_000) });
        if (r.status === 429 || r.status >= 500) {
          ultimo = `${p.nombre} ${r.status}`;
          const pide = Number(r.headers.get('retry-after')) || 0;
          const ms = Math.min(15 * 60_000, Math.max(15_000, pide * 1000 + 2000));
          if (esperado + ms > 3 * 3600_000) break;
          if (r.status === 429) console.log(`[transcripcion] ${p.nombre}: tope de uso, espero ${Math.round(ms / 1000)} s`);
          esperado += ms;
          await esperar(ms);
          continue;
        }
        const d: any = await r.json();
        if (!r.ok) { ultimo = `${p.nombre} ${r.status}: ${JSON.stringify(d).slice(0, 200)}`; break; }
        const segmentos: Segmento[] = (d.segments ?? [])
          // Whisper inventa frases en los silencios: se descartan los tramos donde casi seguro no habla nadie.
          .filter((s: any) => !(Number(s.no_speech_prob) > 0.6 && Number(s.avg_logprob) < -0.8))
          .map((s: any) => ({ inicio: desde + Number(s.start), fin: desde + Number(s.end), texto: String(s.text ?? '').trim() }))
          .filter((s: Segmento) => s.texto);
        return { segmentos, modelo: p.modelo, usdHora: p.usdHora };
      } catch (e) {
        ultimo = `${p.nombre}: ${(e as Error).message}`;
        if (intento >= 3) break;
        await esperar(5000);
      }
    }
  }
  throw new Error(`Whisper no respondió (${ultimo})`);
}

/** Saca repeticiones seguidas (otro vicio de Whisper con música o ruido de fondo). */
function limpiar(segmentos: Segmento[]): Segmento[] {
  const salida: Segmento[] = [];
  for (const s of segmentos) {
    const previo = salida[salida.length - 1];
    if (previo && previo.texto.toLowerCase() === s.texto.toLowerCase()) { previo.fin = s.fin; continue; }
    salida.push({ ...s });
  }
  return salida;
}

/** Texto en párrafos: corta en las pausas largas o cada tanto. */
export function textoEnParrafos(segmentos: Segmento[]): string {
  const parrafos: string[] = [];
  let actual: string[] = [];
  let largo = 0;
  segmentos.forEach((s, i) => {
    actual.push(s.texto);
    largo += s.texto.length;
    const pausa = i + 1 < segmentos.length ? segmentos[i + 1].inicio - s.fin : 0;
    if ((pausa > 1.5 && largo > 300) || largo > 900) { parrafos.push(actual.join(' ')); actual = []; largo = 0; }
  });
  if (actual.length) parrafos.push(actual.join(' '));
  return parrafos.join('\n\n');
}

const tiempoVtt = (seg: number) => {
  const ms = Math.max(0, Math.round(seg * 1000));
  const h = Math.floor(ms / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000), s = Math.floor((ms % 60_000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
};

/** Subtítulos WebVTT: cada segmento largo se parte en renglones de hasta ~12 palabras, con el tiempo repartido. */
export function vtt(segmentos: Segmento[]): string {
  const cues: string[] = [];
  for (const s of segmentos) {
    const palabras = s.texto.split(/\s+/).filter(Boolean);
    const trozos = Math.max(1, Math.ceil(palabras.length / 12));
    const porTrozo = Math.ceil(palabras.length / trozos);
    const dur = (s.fin - s.inicio) / trozos;
    for (let i = 0; i < trozos; i++) {
      const texto = palabras.slice(i * porTrozo, (i + 1) * porTrozo).join(' ');
      if (texto) cues.push(`${tiempoVtt(s.inicio + i * dur)} --> ${tiempoVtt(s.inicio + (i + 1) * dur)}\n${texto}`);
    }
  }
  return `WEBVTT\n\n${cues.join('\n\n')}\n`;
}

const reloj = (seg: number) => `${Math.floor(seg / 60)}:${String(Math.floor(seg % 60)).padStart(2, '0')}`;

async function proponerCapitulos(titulo: string, segmentos: Segmento[], duracion: number, usuarioId: string | null) {
  if (!config.openrouterKey || duracion < 240 || segmentos.length < 10) return [];
  const lineas = segmentos.map((s) => `[${reloj(s.inicio)}] ${s.texto}`).join('\n').slice(0, 150_000);
  const respuesta = await pedirIA({
    uso: 'capitulos',
    usuarioId: usuarioId as string,
    modelo: config.modeloEditor,
    maxTokens: 1200,
    json: true,
    mensajes: [
      { role: 'system', content: 'Sos editor de contenidos de un estudio jurídico argentino. Escribís en español rioplatense. Respondés solo JSON.' },
      { role: 'user', content: `Dividí la clase «${titulo}» (${reloj(duracion)}) en capítulos según los cambios de tema, para que el alumno pueda saltar a cada parte.\n\nReglas: entre 3 y ${Math.min(12, Math.max(3, Math.round(duracion / 300)))} capítulos; el primero en el segundo 0; títulos cortos (hasta 7 palabras), concretos, sin numerar; usá solo lo que se dice.\n\nRespondé {"capitulos":[{"segundo":0,"titulo":"..."}]}.\n\nTranscripción con tiempos:\n${lineas}` },
    ],
  });
  const lista = (leerJson(respuesta).capitulos ?? []) as { segundo: unknown; titulo: unknown }[];
  const salida: { segundo: number; titulo: string }[] = [];
  for (const c of lista) {
    const segundo = Math.round(Number(c.segundo));
    const tituloCap = String(c.titulo ?? '').trim().slice(0, 80);
    if (!tituloCap || !Number.isFinite(segundo) || segundo < 0 || segundo >= duracion) continue;
    if (salida.length && segundo <= salida[salida.length - 1].segundo + 20) continue;
    salida.push({ segundo, titulo: tituloCap });
  }
  if (salida.length) salida[0].segundo = 0;
  return salida.length >= 2 ? salida : [];
}

async function transcribir(aid: string) {
  const a = await q1(
    `select a.id, a.clase_id, a.subido_por, a.duracion_seg, cl.titulo, cl.transcripcion, cl.transcripcion_auto
       from archivos a left join clases cl on cl.id = a.clase_id
      where a.id = $1 and a.tipo = 'video' and a.estado = 'listo'`,
    [aid],
  );
  if (!a) return;
  if (!PROVEEDORES().length) { await q(`update archivos set transcripcion_estado = 'sin_clave' where id = $1`, [aid]); return; }
  await q(`update archivos set transcripcion_estado = 'procesando' where id = $1`, [aid]);
  const carpeta = path.join(DIR_ARCHIVOS, `${aid}.audio`);
  try {
    await rm(carpeta, { recursive: true, force: true });
    await mkdir(carpeta, { recursive: true });
    await correr('ffmpeg', ['-hide_banner', '-y', '-i', rutaVideo(aid), '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'libmp3lame', '-b:a', '32k',
      '-f', 'segment', '-segment_time', String(TRAMO_SEG), '-reset_timestamps', '1', path.join(carpeta, '%03d.mp3')]);
    const tramos = (await readdir(carpeta)).filter((f) => f.endsWith('.mp3')).sort();
    let segmentos: Segmento[] = [];
    let costo = 0;
    let modelo = '';
    for (const [i, f] of tramos.entries()) {
      const r = await whisper(await readFile(path.join(carpeta, f)), f, i * TRAMO_SEG);
      segmentos.push(...r.segmentos);
      modelo = r.modelo;
      const segundos = Math.max(0, Math.min(TRAMO_SEG, Number(a.duracion_seg) - i * TRAMO_SEG));
      costo += (segundos / 3600) * r.usdHora;
      q(`insert into consumo (servicio, unidades, costo_usd) values ($1, $2, $3)`,
        [r.modelo === 'whisper-1' ? 'openai_audio' : 'groq_audio', segundos, ((segundos / 3600) * r.usdHora).toFixed(6)]).catch(() => {});
    }
    segmentos = limpiar(segmentos);
    if (!segmentos.length) throw new Error('No se escuchó a nadie hablar en el video.');
    q('insert into ia_uso (usuario_id, uso, modelo, costo_usd) values ($1, $2, $3, $4)', [a.subido_por, 'transcripcion', modelo, costo.toFixed(6)])
      .catch((e) => console.error('[transcripcion] costo:', e.message));

    await writeFile(rutaSubtitulos(aid), vtt(segmentos));
    await q(`update archivos set transcripcion_estado = 'listo', subtitulos = true where id = $1`, [aid]);
    if (a.clase_id) {
      // Una transcripción escrita a mano no se pisa; una automática anterior (de otro video) sí.
      if (!a.transcripcion?.trim() || a.transcripcion_auto) {
        await q(`update clases set transcripcion = $2, transcripcion_auto = true where id = $1`, [a.clase_id, textoEnParrafos(segmentos)]);
      }
      const capitulos = await proponerCapitulos(a.titulo, segmentos, Number(a.duracion_seg), a.subido_por)
        .catch((e) => { console.error('[transcripcion] capítulos:', e.message); return []; });
      await q(`update clases set capitulos = $2 where id = $1 and video_id = $3`, [a.clase_id, JSON.stringify(capitulos), aid]);
    }
    console.log(`[transcripcion] ${aid}: ${segmentos.length} segmentos, US$ ${costo.toFixed(3)}`);
  } catch (e) {
    console.error(`[transcripcion] ${aid}:`, (e as Error).message);
    await q(`update archivos set transcripcion_estado = 'error' where id = $1`, [aid]);
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
}

export function encolarTranscripcion(aid: string) {
  enFila(() => transcribir(aid));
}

despuesDeVideo((aid) => {
  void q(`update archivos set transcripcion_estado = 'pendiente' where id = $1`, [aid]).then(() => encolarTranscripcion(aid));
});

/** Al arrancar: lo que quedó a medias y, si ya hay clave, lo que esperaba la clave. */
export async function iniciarTranscripciones() {
  const estados = PROVEEDORES().length ? ['pendiente', 'procesando', 'sin_clave'] : ['pendiente', 'procesando'];
  const filas = await q(
    `select id from archivos where tipo = 'video' and estado = 'listo' and (transcripcion_estado = any($1) or transcripcion_estado is null) order by created_at`,
    [estados],
  );
  for (const f of filas) encolarTranscripcion(f.id);
}

ruta('POST', '/api/admin/archivos/:id/transcribir', { acceso: 'admin', limite: { max: 20, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  if (!/^[0-9a-f-]{36}$/.test(c.params.id)) throw new ErrorHttp(404, 'No existe.');
  const a = await q1(`select id from archivos where id = $1 and tipo = 'video' and estado = 'listo'`, [c.params.id]);
  if (!a) throw new ErrorHttp(404, 'Ese video no existe o todavía se está preparando.');
  if (!PROVEEDORES().length) throw new ErrorHttp(503, 'Falta la clave de Whisper (GROQ_API_KEY) en el servidor.');
  await q(`update archivos set transcripcion_estado = 'pendiente' where id = $1`, [a.id]);
  encolarTranscripcion(a.id);
  return { ok: true };
});

// Videos y archivos de las clases, guardados en el servidor.
//
// Subida por partes (así un video de Zoom de 1 o 2 GB no depende de una sola conexión y se puede retomar):
//   1. POST /api/admin/archivos            → crea el registro y el archivo vacío.
//   2. PUT  /api/admin/archivos/:id/parte?desde=N  → agrega una parte (hasta 16 MB) en la posición N.
//   3. Con la última parte, el video pasa a «procesando»: ffmpeg lo deja en MP4 listo para la web
//      (si ya viene en H.264/AAC, solo lo reacomoda, sin recodificar) y saca una miniatura.
// Reproducción: GET /api/archivos/:id solo para administración o alumnos con inscripción activa, con
// soporte de rangos para adelantar y retroceder.

import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, rename, rm, stat, statfs } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { config } from './config';
import { q, q1 } from './db';
import { ruta, ErrorHttp, type Ctx, type CtxUsuario } from './http';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = (v: string) => { if (!UUID.test(v)) throw new ErrorHttp(404, 'No existe.'); return v; };

const DIR = path.resolve(config.archivosDir);
const MAX_PARTE = 16 * 1024 * 1024;
const MAX_VIDEO = 6 * 1024 ** 3;
const MAX_ADJUNTO = 150 * 1024 ** 2;
const EXT_ADJUNTO = /\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp|txt|rtf|csv|zip|png|jpe?g|webp|mp3|m4a)$/i;

export const DIR_ARCHIVOS = DIR;
const rutaParte = (aid: string) => path.join(DIR, `${aid}.parte`);
export const rutaVideo = (aid: string) => path.join(DIR, `${aid}.mp4`);
/** Versión liviana (360p) para conexiones lentas. */
const rutaLiviano = (aid: string) => path.join(DIR, `${aid}.360.mp4`);
export const rutaSubtitulos = (aid: string) => path.join(DIR, `${aid}.vtt`);
const rutaMiniatura = (aid: string) => path.join(DIR, `${aid}.jpg`);
const rutaAdjunto = (aid: string) => path.join(DIR, `${aid}.bin`);

/** Avance del procesamiento en curso (porcentaje), solo en memoria. */
const avance = new Map<string, number>();

function mimeDe(nombre: string): string {
  const ext = nombre.toLowerCase().split('.').pop() ?? '';
  return ({
    pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', odp: 'application/vnd.oasis.opendocument.presentation',
    txt: 'text/plain; charset=utf-8', rtf: 'application/rtf', csv: 'text/csv; charset=utf-8', zip: 'application/zip',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', mp3: 'audio/mpeg', m4a: 'audio/mp4',
  } as Record<string, string>)[ext] ?? 'application/octet-stream';
}

export async function borrarArchivos(aid: string) {
  await Promise.all([rutaParte(aid), rutaVideo(aid), rutaLiviano(aid), rutaSubtitulos(aid), rutaMiniatura(aid), rutaAdjunto(aid)]
    .map((r) => rm(r, { force: true })));
  await rm(path.join(DIR, `${aid}.audio`), { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Procesamiento con ffmpeg (de a un video por vez: la VPS tiene 2 núcleos)
// ---------------------------------------------------------------------------

export function correr(cmd: string, args: string[], alLeer?: (linea: string) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let salida = '';
    let errores = '';
    p.stdout.on('data', (d: Buffer) => {
      const t = d.toString();
      salida += t;
      if (salida.length > 2_000_000) salida = salida.slice(-1_000_000);
      if (alLeer) t.split('\n').forEach(alLeer);
    });
    p.stderr.on('data', (d: Buffer) => { errores = (errores + d.toString()).slice(-4000); });
    p.on('error', reject);
    p.on('close', (codigo) => (codigo === 0 ? resolve(salida) : reject(new Error(`${cmd} terminó con ${codigo}: ${errores.split('\n').filter(Boolean).slice(-3).join(' | ')}`))));
  });
}

let cola: Promise<void> = Promise.resolve();
/** Todo lo que usa ffmpeg va en fila, de a uno. */
export function enFila(tarea: () => Promise<void>) {
  cola = cola.then(tarea).catch((e) => console.error('[archivos] cola:', e));
}
export function encolarVideo(aid: string) {
  enFila(() => procesarVideo(aid));
}

/** Lo que se hace con un video ya listo (la transcripción la registra transcripcion.ts). */
const despues: ((aid: string) => void)[] = [];
export function despuesDeVideo(f: (aid: string) => void) { despues.push(f); }

/** Una copia en 360p para quien mira con datos o mala conexión. Va después de la transcripción. */
export function encolarLiviano(aid: string) {
  enFila(async () => {
    const a = await q1(`select id from archivos where id = $1 and estado = 'listo' and not liviano`, [aid]);
    if (!a) return;
    const info = JSON.parse(await correr('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', rutaVideo(aid)]));
    const alto = Number(info.streams?.find((x: any) => x.codec_type === 'video')?.height) || 0;
    if (alto <= 400) return;
    const temporal = path.join(DIR, `${aid}.360.tmp.mp4`);
    try {
      await correr('ffmpeg', ['-hide_banner', '-y', '-i', rutaVideo(aid), '-map', '0:v:0', '-map', '0:a:0?',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p', '-vf', 'scale=-2:360', '-threads', '2',
        '-c:a', 'aac', '-b:a', '64k', '-ac', '1', '-movflags', '+faststart', temporal]);
      await rename(temporal, rutaLiviano(aid));
      await q(`update archivos set liviano = true where id = $1`, [aid]);
    } catch (e) {
      await rm(temporal, { force: true });
      console.error(`[archivos] versión liviana ${aid}:`, (e as Error).message);
    }
  });
}

async function procesarVideo(aid: string) {
  const fila = await q1(`select id, clase_id from archivos where id = $1 and tipo = 'video' and estado = 'procesando'`, [aid]);
  if (!fila) return;
  const entrada = rutaParte(aid);
  const temporal = path.join(DIR, `${aid}.tmp.mp4`);
  avance.set(aid, 0);
  try {
    const info = JSON.parse(await correr('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', entrada]));
    const video = info.streams?.find((s: any) => s.codec_type === 'video');
    const audio = info.streams?.find((s: any) => s.codec_type === 'audio');
    if (!video) throw new Error('El archivo no tiene video o no se pudo leer.');
    const duracion = Math.round(Number(info.format?.duration) || 0);
    const alto = Number(video.height) || 0;
    // H.264 + AAC (lo de Zoom y la mayoría de las cámaras) se copia tal cual: rápido y sin perder calidad.
    const copiar = video.codec_name === 'h264' && (video.pix_fmt === 'yuv420p' || video.pix_fmt === 'yuvj420p') && alto <= 1080
      && (!audio || audio.codec_name === 'aac');
    const args = ['-hide_banner', '-y', '-i', entrada, '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn'];
    if (copiar) args.push('-c', 'copy');
    else {
      args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
        '-vf', "scale='if(gt(ih,720),-2,iw)':'if(gt(ih,720),720,ih)'", '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-threads', '2');
    }
    args.push('-movflags', '+faststart', '-progress', 'pipe:1', '-nostats', temporal);
    await correr('ffmpeg', args, (l) => {
      const m = /^out_time_ms=(\d+)/.exec(l);
      if (m && duracion > 0) avance.set(aid, Math.min(99, Math.round(Number(m[1]) / 10_000 / duracion)));
    });
    await rename(temporal, rutaVideo(aid));
    await rm(entrada, { force: true });
    const segundo = String(Math.max(1, Math.min(10, Math.floor(duracion / 3))));
    await correr('ffmpeg', ['-hide_banner', '-y', '-ss', segundo, '-i', rutaVideo(aid), '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '4', rutaMiniatura(aid)])
      .catch((e) => console.error('[archivos] miniatura:', e.message));
    const { size } = await stat(rutaVideo(aid));
    await q(`update archivos set estado = 'listo', duracion_seg = $2, bytes = $3, error = null where id = $1`, [aid, duracion, size]);
    if (fila.clase_id) {
      // El video nuevo reemplaza al anterior de la clase: el viejo se borra del disco.
      const previo = await q1(`select video_id from clases where id = $1`, [fila.clase_id]);
      if (previo?.video_id && previo.video_id !== aid) {
        await q(`update clases set video_id = null where id = $1`, [fila.clase_id]);
        await q(`delete from archivos where id = $1`, [previo.video_id]);
        await borrarArchivos(previo.video_id);
      }
      await q(`update clases set video_id = $2, duracion_min = greatest(1, round($3 / 60.0)::int) where id = $1`, [fila.clase_id, aid, duracion]);
    }
    console.log(`[archivos] video ${aid} listo (${copiar ? 'copiado' : 'recodificado'}, ${duracion}s)`);
    for (const f of despues) f(aid);
    encolarLiviano(aid);
  } catch (e) {
    console.error(`[archivos] video ${aid}:`, (e as Error).message);
    await rm(temporal, { force: true });
    await q(`update archivos set estado = 'error', error = $2 where id = $1`, [aid, 'No se pudo procesar el video. Probá con otro archivo (MP4 o MOV).']);
  } finally {
    avance.delete(aid);
  }
}

/** Al arrancar: retoma los videos que quedaron a medio procesar y crea la carpeta. */
export async function iniciarArchivos() {
  await mkdir(DIR, { recursive: true });
  const pendientes = await q(`select id from archivos where estado = 'procesando' order by created_at`);
  for (const p of pendientes) encolarVideo(p.id);
  // Versiones livianas que faltan (videos subidos antes de que existiera, o cortadas por un reinicio).
  for (const v of await q(`select id from archivos where tipo = 'video' and estado = 'listo' and not liviano order by created_at`)) encolarLiviano(v.id);
  const limpiar = async () => {
    // Subidas abandonadas hace más de 2 días.
    const viejas = await q(`delete from archivos where estado = 'subiendo' and created_at < now() - interval '2 days' returning id`);
    for (const v of viejas) await borrarArchivos(v.id);
  };
  setInterval(() => void limpiar().catch((e) => console.error('[archivos] limpieza:', e.message)), 6 * 3600_000).unref();
}

// ---------------------------------------------------------------------------
// Administración: subir, ver estado, asociar y borrar
// ---------------------------------------------------------------------------

const admin = { acceso: 'admin' as const };

export function archivoPublico(a: any) {
  return {
    id: a.id, tipo: a.tipo, nombre: a.nombre, bytes: Number(a.bytes), recibidos: Number(a.recibidos), estado: a.estado,
    duracion_seg: a.duracion_seg, error: a.error, clase_id: a.clase_id, created_at: a.created_at,
    transcripcion_estado: a.transcripcion_estado ?? null, subtitulos: !!a.subtitulos, liviano: !!a.liviano,
    avance: a.estado === 'procesando' ? (avance.get(a.id) ?? 0) : null,
  };
}

ruta('POST', '/api/admin/archivos', { ...admin, limite: { max: 200, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  const d = z.object({
    tipo: z.enum(['video', 'adjunto']),
    clase_id: z.string().regex(UUID),
    nombre: z.string().trim().min(1).max(200),
    bytes: z.number().int().positive(),
  }).parse(c.body);
  const clase = await q1('select id, curso_id from clases where id = $1', [d.clase_id]);
  if (!clase) throw new ErrorHttp(404, 'Esa clase no existe.');
  if (d.tipo === 'video' && d.bytes > MAX_VIDEO) throw new ErrorHttp(413, 'El video supera los 6 GB. Exportalo con menos calidad o cortalo en partes.');
  if (d.tipo === 'adjunto') {
    if (d.bytes > MAX_ADJUNTO) throw new ErrorHttp(413, 'El archivo supera los 150 MB.');
    if (!EXT_ADJUNTO.test(d.nombre)) throw new ErrorHttp(400, 'Ese tipo de archivo no se acepta. Subí PDF, Word, Excel, PowerPoint, texto, imágenes, audio o ZIP.');
  }
  await mkdir(DIR, { recursive: true });
  const libre = await statfs(DIR).then((s) => s.bavail * s.bsize).catch(() => Infinity);
  // El video necesita lugar para el original y para la versión final mientras se procesa.
  if (libre < d.bytes * (d.tipo === 'video' ? 2.2 : 1.2) + 2 * 1024 ** 3) {
    throw new ErrorHttp(507, 'No queda espacio suficiente en el servidor para ese archivo. Avisale al administrador técnico.');
  }
  const a = await q1(
    `insert into archivos (tipo, curso_id, clase_id, nombre, mime, bytes, subido_por) values ($1, $2, $3, $4, $5, $6, $7) returning *`,
    [d.tipo, clase.curso_id, clase.id, d.nombre, d.tipo === 'video' ? 'video/mp4' : mimeDe(d.nombre), d.bytes, c.usuario.id],
  );
  await (await open(rutaParte(a.id), 'w')).close();
  return { archivo: archivoPublico(a), parte: 8 * 1024 * 1024 };
});

ruta('PUT', '/api/admin/archivos/:id/parte', { ...admin, flujo: true }, async (c: CtxUsuario) => {
  const aid = id(c.params.id);
  const desde = Number(c.url.searchParams.get('desde'));
  const largo = Number(c.req.headers['content-length']);
  if (!Number.isFinite(largo) || largo <= 0 || largo > MAX_PARTE) throw new ErrorHttp(413, 'Parte inválida.');
  const a = await q1('select * from archivos where id = $1', [aid]);
  if (!a) throw new ErrorHttp(404, 'Esa subida no existe.');
  if (a.estado !== 'subiendo') return { archivo: archivoPublico(a) };
  const recibidos = Number(a.recibidos);
  // Una parte repetida (reintento después de un corte) se ignora: ya está escrita.
  if (desde + largo <= recibidos) { c.req.resume(); return { archivo: archivoPublico(a) }; }
  if (desde !== recibidos) throw new ErrorHttp(409, `Se esperaba la parte que empieza en ${recibidos}.`, 'fuera_de_orden');
  if (desde + largo > Number(a.bytes)) throw new ErrorHttp(400, 'La parte se pasa del tamaño declarado.');

  let escritos = 0;
  await new Promise<void>((resolve, reject) => {
    const destino = createWriteStream(rutaParte(aid), { flags: 'r+', start: desde });
    c.req.on('data', (d: Buffer) => { escritos += d.length; });
    c.req.on('aborted', () => reject(new ErrorHttp(400, 'Se cortó la subida.')));
    destino.on('error', reject);
    destino.on('finish', resolve);
    c.req.pipe(destino);
  });
  if (escritos !== largo) throw new ErrorHttp(400, 'La parte llegó incompleta. Se reintenta.');

  const total = recibidos + escritos;
  const completo = total >= Number(a.bytes);
  let estado = 'subiendo';
  if (completo) {
    if (a.tipo === 'video') estado = 'procesando';
    else { await rename(rutaParte(aid), rutaAdjunto(aid)); estado = 'listo'; }
  }
  const fila = await q1(`update archivos set recibidos = $2, estado = $3 where id = $1 returning *`, [aid, total, estado]);
  if (completo && a.tipo === 'video') encolarVideo(aid);
  return { archivo: archivoPublico(fila) };
});

ruta('GET', '/api/admin/archivos/:id', admin, async (c: CtxUsuario) => {
  const a = await q1('select * from archivos where id = $1', [id(c.params.id)]);
  if (!a) throw new ErrorHttp(404, 'No existe.');
  return { archivo: archivoPublico(a) };
});

ruta('GET', '/api/admin/clases/:id/archivos', admin, async (c: CtxUsuario) => {
  const filas = await q(`select * from archivos where clase_id = $1 order by created_at`, [id(c.params.id)]);
  return { archivos: filas.map(archivoPublico) };
});

ruta('DELETE', '/api/admin/archivos/:id', admin, async (c: CtxUsuario) => {
  const aid = id(c.params.id);
  const a = await q1('select id, estado from archivos where id = $1', [aid]);
  if (!a) return;
  if (a.estado === 'procesando') throw new ErrorHttp(409, 'El video se está procesando. Esperá a que termine para borrarlo.');
  await q('update clases set video_id = null where video_id = $1', [aid]);
  await q('delete from archivos where id = $1', [aid]);
  await borrarArchivos(aid);
});

/** Espacio del servidor, para mostrarlo en el panel. */
ruta('GET', '/api/admin/espacio', admin, async () => {
  await mkdir(DIR, { recursive: true });
  const s = await statfs(DIR);
  const usados = await q1(`select coalesce(sum(bytes), 0)::bigint as b, count(*)::int as n from archivos where tipo = 'video' and estado = 'listo'`);
  return { libre: s.bavail * s.bsize, videos: Number(usados.b), cantidad: usados.n };
});

// ---------------------------------------------------------------------------
// Alumnos: ver el video, la miniatura y bajar los adjuntos
// ---------------------------------------------------------------------------

async function archivoPermitido(c: Ctx, aid: string, { muestra = false } = {}) {
  const a = await q1(
    `select a.*, exists (select 1 from inscripciones i where i.curso_id = a.curso_id and i.usuario_id = $2 and i.estado = 'activa') as inscripto,
            coalesce((select m.disponible_desde > now() from clases cl join modulos m on m.id = cl.modulo_id where cl.id = a.clase_id), false) as bloqueado,
            exists (select 1 from clases cl join cursos cu on cu.id = cl.curso_id
                     where cl.video_id = a.id and cl.vista_previa and cu.estado in ('publicado', 'proximamente')) as de_muestra
       from archivos a where a.id = $1`,
    [aid, c.usuario?.id ?? null],
  );
  // El video de una clase de muestra lo ve cualquiera (sin cuenta); el resto, solo inscriptos o administración.
  const libre = muestra && a?.tipo === 'video' && a.de_muestra;
  if (!a || (!libre && (!c.usuario || (c.usuario.rol !== 'admin' && (!a.inscripto || a.bloqueado))))) throw new ErrorHttp(404, 'No existe.');
  if (a.estado !== 'listo') throw new ErrorHttp(409, 'Todavía se está preparando.');
  return a;
}

/** Manda un archivo del disco, con rangos (Range) para que el video se pueda adelantar. */
async function enviar(c: Ctx, archivo: string, tipo: string, extra: Record<string, string> = {}) {
  const { size } = await stat(archivo).catch(() => { throw new ErrorHttp(404, 'No existe.'); });
  const res = c.res;
  res.setHeader('Content-Type', tipo);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  let inicio = 0;
  let fin = size - 1;
  const rango = /^bytes=(\d*)-(\d*)$/.exec(String(c.req.headers.range || ''));
  if (rango && (rango[1] || rango[2])) {
    if (rango[1]) { inicio = Number(rango[1]); if (rango[2]) fin = Math.min(Number(rango[2]), size - 1); }
    else { inicio = Math.max(0, size - Number(rango[2])); }
    if (inicio > fin || inicio >= size) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${size}`);
      res.end();
      return;
    }
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${inicio}-${fin}/${size}`);
  } else res.statusCode = 200;
  res.setHeader('Content-Length', String(fin - inicio + 1));
  await new Promise<void>((resolve) => {
    const flujo = createReadStream(archivo, { start: inicio, end: fin });
    flujo.on('error', () => { res.destroy(); resolve(); });
    res.on('close', () => { flujo.destroy(); resolve(); });
    flujo.pipe(res);
  });
}

ruta('GET', '/api/archivos/:id', {}, async (c: Ctx) => {
  const a = await archivoPermitido(c, id(c.params.id), { muestra: true });
  if (a.tipo === 'video') {
    const liviana = c.url.searchParams.get('calidad') === 'liviana' && a.liviano;
    return enviar(c, liviana ? rutaLiviano(a.id) : rutaVideo(a.id), 'video/mp4');
  }
  const nombre = a.nombre.replace(/["\\\r\n]/g, '');
  // ?ver=1: se muestra en el navegador (la proyección abre el PDF en pantalla) en lugar de descargarse.
  const modo = c.url.searchParams.get('ver') === '1' ? 'inline' : 'attachment';
  return enviar(c, rutaAdjunto(a.id), a.mime, {
    'Content-Disposition': `${modo}; filename="${nombre.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(nombre)}`,
  });
});

ruta('GET', '/api/archivos/:id/miniatura', {}, async (c: Ctx) => {
  const a = await archivoPermitido(c, id(c.params.id), { muestra: true });
  return enviar(c, rutaMiniatura(a.id), 'image/jpeg');
});

ruta('GET', '/api/archivos/:id/subtitulos', {}, async (c: Ctx) => {
  const a = await archivoPermitido(c, id(c.params.id), { muestra: true });
  if (!a.subtitulos) throw new ErrorHttp(404, 'No existe.');
  return enviar(c, rutaSubtitulos(a.id), 'text/vtt; charset=utf-8');
});

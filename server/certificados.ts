// Certificados: emisión automática, PDF con QR, verificación pública por código y sello en Bitcoin.

import { createHash, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { LineCapStyle, PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { encode } from 'uqr';
import { ruta, ErrorHttp, type Ctx, type CtxUsuario } from './http';
import { q, q1 } from './db';
import { config } from './config';
import { correoCertificado } from './correo';
import { revisarOts, sellarBitcoin } from './ots';

/** Un encuentro en vivo cuenta si el alumno asistió o vio entera su grabación (no la presentación de muestra). */
export const CUMPLIDO_SQL = (modulo: string, usuario: string) => `(
  exists (select 1 from asistencias a where a.modulo_id = ${modulo}.id and a.usuario_id = ${usuario})
  or exists (select 1 from progreso p join clases cl on cl.id = p.clase_id
              where cl.modulo_id = ${modulo}.id and p.usuario_id = ${usuario} and not cl.vista_previa
                and (cl.video_id is not null or cl.youtube_id is not null)))`;

// Sin 0/O ni 1/I/L: el código se puede dictar o tipear sin confusiones.
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function nuevoCodigo(): string {
  const bloque = () => Array.from({ length: 5 }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');
  return `MR-${bloque()}-${bloque()}`;
}

export const normalizarCodigo = (c: string) => c.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');

/**
 * Emite el certificado si el alumno cumplió todo: inscripción activa, todas las clases
 * vistas y, si el curso lo exige, examen aprobado. Se puede llamar las veces que haga falta.
 */
export async function emitirSiCorresponde(usuarioId: string, cursoId: string): Promise<string | null> {
  const ya = await q1('select codigo from certificados where usuario_id = $1 and curso_id = $2', [usuarioId, cursoId]);
  if (ya) return ya.codigo;

  const d = await q1(
    `select c.titulo, c.slug, c.docente, c.horas, c.requiere_examen, u.nombre, u.apellido, u.email,
            -- Grabado: todas las clases vistas. En vivo: todos los encuentros, por asistencia o viendo la grabación.
            case when c.modalidad = 'en_vivo' then (select count(*)::int from modulos m where m.curso_id = c.id)
                 else (select count(*)::int from clases where curso_id = c.id) end as total,
            case when c.modalidad = 'en_vivo' then (select count(*)::int from modulos m where m.curso_id = c.id and ${CUMPLIDO_SQL('m', 'u.id')})
                 else (select count(*)::int from progreso p join clases cl on cl.id = p.clase_id
                        where p.usuario_id = u.id and cl.curso_id = c.id) end as vistas,
            (select max(nota) from intentos_examen where usuario_id = u.id and curso_id = c.id and aprobado) as nota
       from cursos c, usuarios u
      where c.id = $2 and u.id = $1
        and exists (select 1 from inscripciones i where i.usuario_id = u.id and i.curso_id = c.id and i.estado = 'activa')`,
    [usuarioId, cursoId],
  );
  if (!d || d.total === 0 || d.vistas < d.total) return null;
  if (d.requiere_examen && d.nota === null) return null;

  const nombreAlumno = `${d.nombre} ${d.apellido}`.trim();
  for (let intento = 0; intento < 5; intento++) {
    const codigo = nuevoCodigo();
    const cert = {
      codigo, nombre_alumno: nombreAlumno, titulo_curso: d.titulo, docente: d.docente, horas: d.horas,
      nota: d.requiere_examen ? d.nota : null, emitido_at: new Date(),
    };
    const texto = textoSellado(cert);
    const fila = await q1(
      `insert into certificados (codigo, usuario_id, curso_id, nombre_alumno, titulo_curso, docente, horas, nota, emitido_at, sello_texto, sello_huella)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       on conflict do nothing returning id, codigo`,
      [codigo, usuarioId, cursoId, nombreAlumno, d.titulo, d.docente, d.horas, cert.nota, cert.emitido_at, texto, huellaDe(texto)],
    );
    if (fila) {
      correoCertificado(d.email, d.nombre, d.titulo, codigo, d.slug).catch(() => {});
      if (config.selloBitcoin) void pedirSello(fila.id, huellaDe(texto));
      return codigo;
    }
    // O chocó el código (rarísimo) o lo emitió otro pedido en paralelo.
    const otro = await q1('select codigo from certificados where usuario_id = $1 and curso_id = $2', [usuarioId, cursoId]);
    if (otro) return otro.codigo;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Sello en Bitcoin (OpenTimestamps)
// ---------------------------------------------------------------------------
//
// Al emitirse, los datos del certificado se escriben siempre en el mismo formato (sello_texto) y se sella su
// huella. En unas horas los calendarios la escriben en un bloque de Bitcoin. Desde entonces cualquiera puede
// comprobar, sin depender del estudio, que el certificado existía con esos datos en esa fecha y que no se tocó:
// baja el texto y el comprobante .ots desde la verificación y los carga en opentimestamps.org.

interface DatosCertificado {
  codigo: string;
  nombre_alumno: string;
  titulo_curso: string;
  docente: string;
  horas: number;
  nota: number | null;
  emitido_at: Date | string;
}

/** Los datos que se sellan, siempre en el mismo formato. No cambiar: los sellos ya hechos dependen de esto. */
export function textoSellado(c: DatosCertificado): string {
  return [
    'Certificado del Estudio Jurídico Marco Rossi',
    `Código: ${c.codigo}`,
    `Otorgado a: ${c.nombre_alumno}`,
    `Curso: ${c.titulo_curso}`,
    `Docente: ${c.docente}`,
    c.horas > 0 ? `Carga horaria: ${c.horas} ${c.horas === 1 ? 'hora' : 'horas'}` : null,
    c.nota !== null ? `Calificación: ${c.nota}/100` : null,
    `Emitido: ${new Date(c.emitido_at).toISOString()}`,
  ].filter((l) => l !== null).join('\n') + '\n';
}

export const huellaDe = (texto: string) => createHash('sha256').update(texto, 'utf8').digest('hex');

/** Pide el sello a los calendarios. Si ninguno responde, la revisión periódica lo vuelve a intentar. */
async function pedirSello(id: string, huella: string): Promise<void> {
  try {
    const { ots } = await sellarBitcoin(huella);
    await q('update certificados set sello_pedido_at = now(), sello_ots = coalesce($2, sello_ots) where id = $1', [id, ots]);
  } catch (e) {
    console.error('[sello] pedido:', (e as Error).message);
  }
}

let revisando = false;

/** Completa lo pendiente: certificados de antes del sello, pedidos que fallaron y sellos que ya entraron en un bloque. */
export async function revisarSellos(): Promise<void> {
  if (revisando) return;
  revisando = true;
  try {
    // Certificados emitidos antes de que existiera el sello: se les arma el texto con sus datos tal cual.
    for (const c of await q('select * from certificados where sello_huella is null limit 200')) {
      const texto = textoSellado(c);
      await q('update certificados set sello_texto = $2, sello_huella = $3 where id = $1 and sello_huella is null', [c.id, texto, huellaDe(texto)]);
    }
    if (!config.selloBitcoin) return;

    const sinSello = await q(
      `select id, sello_huella from certificados
        where sello_ots is null and revocado_at is null
          and (sello_pedido_at is null or sello_pedido_at < now() - interval '1 hour')
        order by emitido_at limit 20`,
    );
    for (const c of sinSello) await pedirSello(c.id, c.sello_huella);

    // Los calendarios tardan unas horas en escribir en Bitcoin: se pregunta como mucho una vez por hora.
    const pendientes = await q(
      `select id, sello_ots, sello_huella from certificados
        where sello_ots is not null and sello_bloque is null
          and sello_pedido_at < now() - interval '1 hour'
          and (sello_revisado_at is null or sello_revisado_at < now() - interval '1 hour')
        order by emitido_at limit 20`,
    );
    for (const c of pendientes) {
      try {
        const e = await revisarOts(c.sello_ots, c.sello_huella);
        const listo = e.bitcoin?.verificado ? e.bitcoin : null;
        await q(
          `update certificados set sello_ots = $2, sello_revisado_at = now(), sello_bloque = $3, sello_bloque_at = $4 where id = $1`,
          [c.id, e.ots, listo?.bloque ?? null, listo?.hora || null],
        );
      } catch (e) {
        console.error('[sello] revisión:', (e as Error).message);
        await q('update certificados set sello_revisado_at = now() where id = $1', [c.id]);
      }
    }
  } catch (e) {
    console.error('[sello]', (e as Error).message);
  } finally {
    revisando = false;
  }
}

export function iniciarSellos(): void {
  setTimeout(() => void revisarSellos(), 60_000).unref();
  setInterval(() => void revisarSellos(), 30 * 60_000).unref();
}

/** Lo que muestra la verificación pública sobre el sello. */
function estadoSello(c: { sello_ots: string | null; sello_bloque: number | null; sello_bloque_at: string | Date | null }) {
  if (c.sello_bloque) return { estado: 'registrado' as const, bloque: c.sello_bloque, fecha: c.sello_bloque_at };
  if (c.sello_ots) return { estado: 'en_curso' as const };
  return null;
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

let logoCache: Buffer | null = null;
function logo(): Buffer | null {
  if (logoCache) return logoCache;
  try {
    logoCache = readFileSync(new URL('./recursos/logo-azul.png', import.meta.url));
  } catch {
    logoCache = null;
  }
  return logoCache;
}

let aliadoCache: Buffer | null | undefined;
function aliado(): Buffer | null {
  if (aliadoCache !== undefined) return aliadoCache;
  try {
    aliadoCache = readFileSync(new URL('./recursos/irl1-oscuro.png', import.meta.url));
  } catch {
    aliadoCache = null;
  }
  return aliadoCache;
}

const NAVY = rgb(1 / 255, 16 / 255, 30 / 255);
const MEDIO = rgb(49 / 255, 56 / 255, 82 / 255);
const ACENTO = rgb(87 / 255, 124 / 255, 142 / 255);
const HIELO = rgb(199 / 255, 217 / 255, 229 / 255);
const NARANJA_BTC = rgb(247 / 255, 147 / 255, 26 / 255);

// Ícono de Bitcoin de lucide (licencia ISC), en una grilla de 24 × 24.
const ICONO_BITCOIN =
  'M11.767 19.089c4.924.868 6.14-6.025 1.216-6.894m-1.216 6.894L5.86 18.047m5.908 1.042-.347 1.97m1.563-8.864c4.924.869 6.14-6.025 1.215-6.893m-1.215 6.893-3.94-.694m5.155-6.2L8.29 4.26m5.908 1.042.348-1.97M7.48 20.364l3.126-17.727';

// Las fuentes estándar del PDF solo cubren WinAnsi: lo que quede afuera se reemplaza.
const seguro = (t: string) => t.replace(/[^\x20-\x7E -ÿ–—“”‘’•…]/g, '?');

function centrado(pag: PDFPage, texto: string, y: number, fuente: PDFFont, tam: number, color = NAVY) {
  const t = seguro(texto);
  pag.drawText(t, { x: (pag.getWidth() - fuente.widthOfTextAtSize(t, tam)) / 2, y, size: tam, font: fuente, color });
}

/** Achica el texto hasta que entre en el ancho disponible. */
function tamQueEntra(texto: string, fuente: PDFFont, tam: number, ancho: number, minimo: number): number {
  let t = tam;
  while (t > minimo && fuente.widthOfTextAtSize(seguro(texto), t) > ancho) t -= 1;
  return t;
}

function partir(texto: string, fuente: PDFFont, tam: number, ancho: number): string[] {
  const lineas: string[] = [];
  let actual = '';
  for (const palabra of seguro(texto).split(/\s+/)) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (fuente.widthOfTextAtSize(prueba, tam) > ancho && actual) {
      lineas.push(actual);
      actual = palabra;
    } else actual = prueba;
  }
  if (actual) lineas.push(actual);
  return lineas;
}

const fechaLarga = (f: Date) =>
  new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Argentina/Tucuman' }).format(f);

/**
 * Medalla «Registro en Bitcoin» arriba a la derecha. El número de bloque va solo cuando ya está confirmado:
 * el PDF queda impreso y no puede decir «en curso»; mientras tanto remite al QR, que muestra el estado real.
 */
function selloBitcoin(pag: PDFPage, cert: any, W: number, H: number, normal: PDFFont, negrita: PDFFont) {
  const cx = W - 122;
  const cy = H - 112;
  const r = 44;
  pag.drawCircle({ x: cx, y: cy, size: r, color: rgb(1, 1, 1), borderColor: NARANJA_BTC, borderWidth: 2.2 });
  pag.drawCircle({ x: cx, y: cy, size: r - 5, borderColor: NARANJA_BTC, borderWidth: 0.6 });
  const escala = 1.3;
  pag.drawSvgPath(ICONO_BITCOIN, {
    x: cx - 12 * escala, y: cy + 11 + 12 * escala, scale: escala,
    borderColor: NARANJA_BTC, borderWidth: 2, borderLineCap: LineCapStyle.Round,
  });
  const medio = (texto: string, y: number, fuente: PDFFont, tam: number, color = NAVY) =>
    pag.drawText(texto, { x: cx - fuente.widthOfTextAtSize(texto, tam) / 2, y, size: tam, font: fuente, color });
  medio('REGISTRO EN', cy - 15, negrita, 6, MEDIO);
  medio('BITCOIN', cy - 27, negrita, 11);
  const pie = cert.sello_bloque
    ? `Blockchain de Bitcoin · bloque ${Number(cert.sello_bloque).toLocaleString('es-AR')}`
    : 'Blockchain de Bitcoin · verificalo con el QR';
  medio(pie, cy - r - 12, normal, 7.5, MEDIO);
}

export async function generarPdf(cert: any): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Certificado ${cert.codigo}`);
  pdf.setAuthor('Estudio Jurídico Marco Rossi');
  const pag = pdf.addPage([841.89, 595.28]); // A4 apaisado
  const W = pag.getWidth();
  const H = pag.getHeight();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const cursiva = await pdf.embedFont(StandardFonts.HelveticaOblique);

  // Marco
  pag.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(1, 1, 1) });
  pag.drawRectangle({ x: 0, y: H - 14, width: W, height: 14, color: NAVY });
  pag.drawRectangle({ x: 0, y: 0, width: W, height: 14, color: NAVY });
  pag.drawRectangle({ x: 28, y: 28, width: W - 56, height: H - 56, borderColor: HIELO, borderWidth: 1.2 });

  const png = logo();
  if (png) {
    const img = await pdf.embedPng(png);
    const alto = 46;
    const ancho = (img.width / img.height) * alto;
    pag.drawImage(img, { x: (W - ancho) / 2, y: H - 108, width: ancho, height: alto });
  } else {
    centrado(pag, 'MARCO ROSSI · ABOGADO', H - 95, negrita, 18);
  }

  centrado(pag, 'CERTIFICADO DE FINALIZACIÓN', H - 158, negrita, 13, ACENTO);
  centrado(pag, 'Se certifica que', H - 196, normal, 13, MEDIO);

  const tamNombre = tamQueEntra(cert.nombre_alumno, negrita, 36, W - 160, 20);
  centrado(pag, cert.nombre_alumno, H - 244, negrita, tamNombre);
  pag.drawLine({ start: { x: W / 2 - 150, y: H - 260 }, end: { x: W / 2 + 150, y: H - 260 }, thickness: 1, color: HIELO });

  centrado(pag, cert.nota !== null ? 'completó y aprobó el curso' : 'completó el curso', H - 290, normal, 13, MEDIO);

  const lineas = partir(cert.titulo_curso, negrita, 22, W - 200).slice(0, 2);
  lineas.forEach((l, i) => centrado(pag, l, H - 326 - i * 28, negrita, 22));
  const yDetalle = H - 326 - lineas.length * 28 - 4;

  const detalle = [
    cert.horas > 0 ? `${cert.horas} horas de formación` : null,
    cert.nota !== null ? `Calificación: ${cert.nota}/100` : null,
    `Emitido el ${fechaLarga(new Date(cert.emitido_at))}`,
  ].filter(Boolean).join('   ·   ');
  centrado(pag, detalle, yDetalle, normal, 11.5, MEDIO);

  // Firma (izquierda)
  const yBase = 78;
  pag.drawLine({ start: { x: 80, y: yBase + 34 }, end: { x: 280, y: yBase + 34 }, thickness: 0.8, color: MEDIO });
  pag.drawText(seguro(cert.docente), { x: 80, y: yBase + 18, size: 12, font: negrita, color: NAVY });
  pag.drawText('Estudio Jurídico Marco Rossi', { x: 80, y: yBase + 3, size: 10, font: cursiva, color: MEDIO });

  // Convenio (centro): el logo de IRL1, con quien se emite la certificación.
  const pngAliado = aliado();
  if (pngAliado) {
    const img = await pdf.embedPng(pngAliado);
    const alto = 30;
    const ancho = (img.width / img.height) * alto;
    centrado(pag, 'En convenio con', yBase + 40, normal, 8.5, MEDIO);
    pag.drawImage(img, { x: (W - ancho) / 2, y: yBase + 3, width: ancho, height: alto });
  }

  // QR (derecha)
  const enlace = `${config.appUrl}/verificar/${cert.codigo}`;
  const qr = encode(enlace, { ecc: 'M', border: 0 });
  const lado = 92;
  const celda = lado / qr.size;
  const x0 = W - 80 - lado;
  const y0 = yBase - 8;
  for (let fila = 0; fila < qr.size; fila++) {
    for (let col = 0; col < qr.size; col++) {
      if (qr.data[fila][col]) {
        pag.drawRectangle({ x: x0 + col * celda, y: y0 + (qr.size - 1 - fila) * celda, width: celda + 0.2, height: celda + 0.2, color: NAVY });
      }
    }
  }
  const derecha = (texto: string, y: number, fuente: PDFFont, tam: number, color = MEDIO) =>
    pag.drawText(texto, { x: x0 - 14 - fuente.widthOfTextAtSize(texto, tam), y, size: tam, font: fuente, color });
  derecha('Código de verificación', y0 + 62, normal, 9.5);
  derecha(cert.codigo, y0 + 44, negrita, 14, NAVY);
  derecha('Escaneá el QR o ingresá el código en', y0 + 24, normal, 8.5);
  derecha(`${config.appUrl.replace(/^https?:\/\//, '')}/verificar`, y0 + 12, normal, 8.5, ACENTO);

  if (cert.sello_bloque || cert.sello_ots || (config.selloBitcoin && cert.sello_huella)) selloBitcoin(pag, cert, W, H, normal, negrita);

  return pdf.save();
}

// ---------------------------------------------------------------------------
// Rutas
// ---------------------------------------------------------------------------

ruta('GET', '/api/certificados', { acceso: 'usuario' }, async (c: CtxUsuario) => ({
  certificados: await q(
    `select ce.codigo, ce.titulo_curso, ce.horas, ce.nota, ce.emitido_at, ce.revocado_at, cu.slug,
            ce.sello_bloque, ce.sello_ots is not null as sello_pedido
       from certificados ce join cursos cu on cu.id = ce.curso_id
      where ce.usuario_id = $1 order by ce.emitido_at desc`,
    [c.usuario.id],
  ),
}));

ruta('GET', '/api/certificados/:codigo/pdf', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  const cert = await q1('select * from certificados where codigo = $1', [normalizarCodigo(c.params.codigo)]);
  if (!cert || (cert.usuario_id !== c.usuario.id && c.usuario.rol !== 'admin')) throw new ErrorHttp(404, 'No existe.');
  if (cert.revocado_at) throw new ErrorHttp(410, 'Este certificado fue revocado.');
  const bytes = await generarPdf(cert);
  c.res.statusCode = 200;
  c.res.setHeader('Content-Type', 'application/pdf');
  c.res.setHeader('Content-Disposition', `inline; filename="certificado-${cert.codigo}.pdf"`);
  c.res.setHeader('Cache-Control', 'private, no-store');
  c.res.end(Buffer.from(bytes));
});

// Pública: es a donde lleva el QR. Muestra solo lo que ya dice el certificado impreso.
ruta('GET', '/api/verificar/:codigo', { limite: { max: 60, ventanaSeg: 600 } }, async (c: Ctx) => {
  const cert = await q1(
    `select codigo, nombre_alumno, titulo_curso, docente, horas, nota, emitido_at, revocado_at,
            sello_huella, sello_ots, sello_bloque, sello_bloque_at
       from certificados where codigo = $1`,
    [normalizarCodigo(c.params.codigo)],
  );
  if (!cert) return { estado: 'inexistente' };
  if (cert.revocado_at) return { estado: 'revocado', codigo: cert.codigo, revocado_at: cert.revocado_at };
  const { revocado_at: _r, sello_ots: _o, sello_bloque: _b, sello_bloque_at: _f, sello_huella, ...datos } = cert;
  return { estado: 'valido', ...datos, huella: sello_huella, bitcoin: estadoSello(cert) };
});

/** Los dos archivos para comprobar el sello por cuenta propia (opentimestamps.org o el programa `ots`). */
async function certificadoSellado(c: Ctx) {
  const cert = await q1(
    'select codigo, revocado_at, sello_texto, sello_ots, sello_bloque from certificados where codigo = $1',
    [normalizarCodigo(c.params.codigo)],
  );
  if (!cert || !cert.sello_texto) throw new ErrorHttp(404, 'No existe.');
  if (cert.revocado_at) throw new ErrorHttp(410, 'Este certificado fue revocado.');
  return cert;
}

function descargar(c: Ctx, tipo: string, nombre: string, cuerpo: Buffer) {
  c.res.statusCode = 200;
  c.res.setHeader('Content-Type', tipo);
  c.res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
  c.res.setHeader('Cache-Control', 'no-store');
  c.res.end(cuerpo);
}

ruta('GET', '/api/verificar/:codigo/datos', { limite: { max: 60, ventanaSeg: 600 } }, async (c: Ctx) => {
  const cert = await certificadoSellado(c);
  descargar(c, 'text/plain; charset=utf-8', `certificado-${cert.codigo}.txt`, Buffer.from(cert.sello_texto, 'utf8'));
});

ruta('GET', '/api/verificar/:codigo/ots', { limite: { max: 60, ventanaSeg: 600 } }, async (c: Ctx) => {
  const cert = await certificadoSellado(c);
  if (!cert.sello_ots || !cert.sello_bloque) throw new ErrorHttp(404, 'El registro en Bitcoin todavía está en curso.');
  descargar(c, 'application/octet-stream', `certificado-${cert.codigo}.txt.ots`, Buffer.from(cert.sello_ots, 'base64'));
});

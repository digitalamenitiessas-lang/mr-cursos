// Enrutador mínimo sobre node:http (mismo criterio que marcorossi-web: sin framework).
// Cada ruta declara qué exige: sesión, email verificado o rol de administrador.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash } from 'node:crypto';
import { config, SEGURO } from './config';
import { q1, q } from './db';

export class ErrorHttp extends Error {
  constructor(public status: number, mensaje: string, public codigo?: string) {
    super(mensaje);
  }
}

export interface Usuario {
  id: string;
  email: string;
  nombre: string;
  apellido: string;
  rol: 'alumno' | 'admin';
  pais: string | null;
  whatsapp: string | null;
  email_verificado: boolean;
  recordatorios?: boolean;
  novedades?: boolean;
}

export interface Ctx {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  params: Record<string, string>;
  body: any;
  crudo: string;
  usuario: Usuario | null;
  sesionId: string | null;
  ip: string;
}

/** Como Ctx, pero con el usuario garantizado (rutas con acceso distinto de «publico»). */
export type CtxUsuario = Ctx & { usuario: Usuario };

type Acceso = 'publico' | 'usuario' | 'verificado' | 'admin';

interface Opciones {
  acceso?: Acceso;
  /** No parsear el body: el manejador necesita el texto exacto (firmas de webhooks). */
  crudo?: boolean;
  /** El manejador lee el body como flujo (subida de archivos): no se junta en memoria. */
  flujo?: boolean;
  /** Tope de pedidos por IP (o por usuario si hay sesión) en una ventana de tiempo. */
  limite?: { max: number; ventanaSeg: number };
}

interface Ruta {
  metodo: string;
  patron: RegExp;
  claves: string[];
  manejador: (c: any) => unknown;
  opciones: Opciones;
}

const rutas: Ruta[] = [];

export function ruta(metodo: string, camino: string, opciones: Opciones, manejador: (c: any) => unknown) {
  const claves: string[] = [];
  const patron = new RegExp(
    '^' + camino.replace(/:[a-zA-Z_]+/g, (m) => { claves.push(m.slice(1)); return '([^/]+)'; }) + '$',
  );
  rutas.push({ metodo, patron, claves, manejador, opciones });
}

// ---------------------------------------------------------------------------
// Cookies y sesión
// ---------------------------------------------------------------------------

export const COOKIE_SESION = 'mrc_sesion';
export const DIAS_SESION = 30;

export const sha256 = (texto: string) => createHash('sha256').update(texto).digest('hex');

export function leerCookie(req: IncomingMessage, nombre: string): string | null {
  const cabecera = req.headers.cookie;
  if (!cabecera) return null;
  for (const parte of cabecera.split(';')) {
    const i = parte.indexOf('=');
    if (i > 0 && parte.slice(0, i).trim() === nombre) return decodeURIComponent(parte.slice(i + 1).trim());
  }
  return null;
}

/** Agrega una cookie sin pisar las que ya se pusieron en esta respuesta. */
export function agregarCookie(res: ServerResponse, nombre: string, valor: string | null, maxAgeSeg: number) {
  const base = `${nombre}=${valor ?? ''}; Path=/; HttpOnly; SameSite=Lax${SEGURO ? '; Secure' : ''}`;
  const nueva = valor ? `${base}; Max-Age=${maxAgeSeg}` : `${base}; Max-Age=0`;
  const previas = res.getHeader('Set-Cookie');
  const lista = Array.isArray(previas) ? previas : previas ? [String(previas)] : [];
  res.setHeader('Set-Cookie', [...lista.filter((c) => !c.startsWith(`${nombre}=`)), nueva]);
}

export function ponerCookieSesion(res: ServerResponse, token: string | null) {
  agregarCookie(res, COOKIE_SESION, token, DIAS_SESION * 86400);
}

async function cargarSesion(req: IncomingMessage): Promise<{ usuario: Usuario; sesionId: string } | null> {
  const token = leerCookie(req, COOKIE_SESION);
  if (!token || token.length < 20) return null;
  const fila = await q1(
    `select s.id as sesion_id, s.ultimo_uso_at, u.id, u.email, u.nombre, u.apellido, u.rol, u.pais,
            u.whatsapp, (u.email_verificado_at is not null) as email_verificado,
            not u.sin_recordatorios as recordatorios, not u.sin_novedades as novedades
       from sesiones s join usuarios u on u.id = s.usuario_id
      where s.token_hash = $1 and s.expira_at > now() and u.activo`,
    [sha256(token)],
  );
  if (!fila) return null;
  // Sesión deslizante: se renueva con el uso, como mucho una vez por hora.
  if (Date.now() - new Date(fila.ultimo_uso_at).getTime() > 3600_000) {
    q(`update sesiones set ultimo_uso_at = now(), expira_at = now() + interval '${DIAS_SESION} days' where id = $1`, [
      fila.sesion_id,
    ]).catch(() => {});
  }
  const { sesion_id, ultimo_uso_at: _u, ...usuario } = fila;
  return { usuario: usuario as Usuario, sesionId: sesion_id };
}

// ---------------------------------------------------------------------------
// Tope de pedidos (en memoria: un solo proceso)
// ---------------------------------------------------------------------------

const contadores = new Map<string, { n: number; hasta: number }>();
setInterval(() => {
  const ahora = Date.now();
  for (const [k, v] of contadores) if (v.hasta < ahora) contadores.delete(k);
}, 60_000).unref();

export function limitar(clave: string, max: number, ventanaSeg: number) {
  const ahora = Date.now();
  const c = contadores.get(clave);
  if (!c || c.hasta < ahora) {
    contadores.set(clave, { n: 1, hasta: ahora + ventanaSeg * 1000 });
    return;
  }
  c.n += 1;
  if (c.n > max) throw new ErrorHttp(429, 'Demasiados intentos. Esperá un momento y probá de nuevo.');
}

// ---------------------------------------------------------------------------
// Body y respuesta
// ---------------------------------------------------------------------------

const MAX_BODY = 2 * 1024 * 1024; // alcanza para la transcripción de una clase larga

function leerBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const partes: Buffer[] = [];
    let total = 0;
    req.on('data', (c: Buffer) => {
      total += c.length;
      if (total > MAX_BODY) {
        reject(new ErrorHttp(413, 'El contenido es demasiado grande.'));
        req.destroy();
        return;
      }
      partes.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(partes).toString('utf8')));
    req.on('error', reject);
  });
}

export function responderJson(res: ServerResponse, status: number, obj: unknown) {
  if (res.writableEnded || res.headersSent) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

function ipDe(req: IncomingMessage): string {
  // Caddy pone X-Real-IP; el servidor solo escucha en 127.0.0.1, así que es confiable.
  const real = req.headers['x-real-ip'];
  return (Array.isArray(real) ? real[0] : real) || req.socket.remoteAddress || 'desconocida';
}

/** Los pedidos que cambian datos tienen que venir de nuestro propio sitio (defensa contra CSRF). */
function origenValido(req: IncomingMessage): boolean {
  const origen = req.headers.origin;
  if (!origen) return true; // llamadas sin navegador (curl, pruebas); la cookie SameSite=Lax cubre el resto
  if (origen === config.appUrl) return true;
  try {
    return new URL(origen).host === req.headers.host;
  } catch {
    return false;
  }
}

export async function atender(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || '/', 'http://localhost');
  const camino = url.pathname.replace(/\/+$/, '') || '/';
  const metodo = req.method || 'GET';
  const inicio = Date.now();
  res.on('finish', () => {
    if (camino !== '/api/health') console.log(`${metodo} ${camino} ${res.statusCode} ${Date.now() - inicio}ms`);
  });

  try {
    let caminoExiste = false;
    for (const r of rutas) {
      const m = r.patron.exec(camino);
      if (!m) continue;
      caminoExiste = true;
      if (r.metodo !== metodo) continue;

      const params: Record<string, string> = {};
      r.claves.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      const ip = ipDe(req);
      const acceso = r.opciones.acceso ?? 'publico';

      const esEscritura = metodo !== 'GET' && metodo !== 'HEAD';
      if (esEscritura && !r.opciones.crudo && !origenValido(req)) throw new ErrorHttp(403, 'Origen no permitido.');

      const sesion = r.opciones.crudo ? null : await cargarSesion(req);
      if (r.opciones.limite) {
        limitar(`${camino}|${sesion?.usuario.id ?? ip}`, r.opciones.limite.max, r.opciones.limite.ventanaSeg);
      }
      if (acceso !== 'publico') {
        if (!sesion) throw new ErrorHttp(401, 'Tenés que iniciar sesión.', 'sin_sesion');
        if (acceso === 'admin' && sesion.usuario.rol !== 'admin') throw new ErrorHttp(403, 'No tenés permiso.');
        if (acceso === 'verificado' && !sesion.usuario.email_verificado) {
          throw new ErrorHttp(403, 'Primero confirmá tu email con el enlace que te enviamos.', 'email_sin_verificar');
        }
      }

      let crudo = '';
      let body: any = {};
      if (esEscritura && !r.opciones.flujo) {
        crudo = await leerBody(req);
        if (!r.opciones.crudo && crudo) {
          if (!(req.headers['content-type'] || '').includes('application/json')) {
            throw new ErrorHttp(415, 'Se esperaba JSON.');
          }
          try {
            body = JSON.parse(crudo);
          } catch {
            throw new ErrorHttp(400, 'JSON inválido.');
          }
        }
      }

      const ctx: Ctx = { req, res, url, params, body, crudo, usuario: sesion?.usuario ?? null, sesionId: sesion?.sesionId ?? null, ip };
      const resultado = await r.manejador(ctx);
      if (!res.writableEnded) responderJson(res, 200, resultado ?? { ok: true });
      return;
    }
    throw caminoExiste ? new ErrorHttp(405, 'Método no permitido.') : new ErrorHttp(404, 'No existe.');
  } catch (e: any) {
    if (e instanceof ErrorHttp) return responderJson(res, e.status, { error: e.message, codigo: e.codigo });
    if (e?.name === 'ZodError') {
      const primero = e.issues?.[0];
      const campo = primero?.path?.length ? `${primero.path.join('.')}: ` : '';
      return responderJson(res, 400, { error: `${campo}${primero?.message ?? 'Datos inválidos.'}` });
    }
    // Clave única repetida, etc.: no filtrar detalles de la base.
    console.error(`[server] ${metodo} ${camino}:`, e);
    responderJson(res, 500, { error: 'Ocurrió un error inesperado. Probá de nuevo en un momento.' });
  }
}

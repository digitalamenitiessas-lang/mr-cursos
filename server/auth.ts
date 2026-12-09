// Cuentas: registro, ingreso, verificación de email, recuperación de contraseña y perfil.
// Sesión: token al azar en cookie HttpOnly; en la base se guarda solo su hash.

import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';
import { ruta, ErrorHttp, ponerCookieSesion, sha256, DIAS_SESION, limitar, type Ctx, type CtxUsuario } from './http';
import { q, q1 } from './db';
import { capacidades, config, PRODUCCION } from './config';
import { correoRecuperacion, correoVerificacion, correosDev } from './correo';

const scrypt = promisify(scryptCb) as (clave: string, sal: Buffer, largo: number) => Promise<Buffer>;

export async function hashearPassword(password: string): Promise<string> {
  const sal = randomBytes(16);
  const hash = await scrypt(password, sal, 64);
  return `scrypt$${sal.toString('hex')}$${hash.toString('hex')}`;
}

async function verificarPassword(password: string, guardado: string): Promise<boolean> {
  const [alg, salHex, hashHex] = guardado.split('$');
  if (alg !== 'scrypt' || !salHex || !hashHex) return false;
  const esperado = Buffer.from(hashHex, 'hex');
  const calculado = await scrypt(password, Buffer.from(salHex, 'hex'), esperado.length);
  return timingSafeEqual(esperado, calculado);
}

// Para que un email inexistente tarde lo mismo que uno real al ingresar.
const HASH_SEÑUELO = hashearPassword(randomBytes(12).toString('hex'));

const nuevoToken = () => randomBytes(32).toString('base64url');

export async function abrirSesion(c: Ctx, usuarioId: string) {
  const token = nuevoToken();
  await q(
    `insert into sesiones (usuario_id, token_hash, expira_at, user_agent)
     values ($1, $2, now() + interval '${DIAS_SESION} days', $3)`,
    [usuarioId, sha256(token), String(c.req.headers['user-agent'] || '').slice(0, 300)],
  );
  ponerCookieSesion(c.res, token);
  // Una cuenta de alumno no se comparte: con más sesiones abiertas que el tope, se cierran las más viejas.
  await q(
    `delete from sesiones where id in (
       select s.id from sesiones s join usuarios u on u.id = s.usuario_id
        where s.usuario_id = $1 and u.rol <> 'admin' order by s.ultimo_uso_at desc offset $2)`,
    [usuarioId, config.maxSesiones],
  );
}

async function crearTokenEmail(usuarioId: string, tipo: 'verificar' | 'recuperar', horas: number): Promise<string> {
  const token = nuevoToken();
  await q(`delete from tokens_email where usuario_id = $1 and tipo = $2`, [usuarioId, tipo]);
  await q(
    `insert into tokens_email (usuario_id, tipo, token_hash, expira_at) values ($1, $2, $3, now() + make_interval(hours => $4))`,
    [usuarioId, tipo, sha256(token), horas],
  );
  return token;
}

async function usuarioPublico(id: string) {
  return q1(
    `select id, email, nombre, apellido, rol, pais, whatsapp, (email_verificado_at is not null) as email_verificado, not sin_recordatorios as recordatorios, not sin_novedades as novedades
       from usuarios where id = $1`,
    [id],
  );
}

const password = z.string().min(8, 'La contraseña debe tener al menos 8 caracteres.').max(200);
const nombre = z.string().trim().min(2, 'Completá este dato.').max(80);

/**
 * WhatsApp en formato internacional, solo dígitos (para wa.me). Sin «+», un número de 10 dígitos se toma como
 * argentino: 381 555 1234 → 5493815551234. Devuelve null si no parece un teléfono.
 */
export function normalizarWhatsapp(texto: string): string | null {
  const t = texto.trim();
  let d = t.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  else if (!t.startsWith('+') && !d.startsWith('54')) {
    d = d.replace(/^0/, '');
    // 381 15 555 1234 → 381 555 1234 (el 15 del celular va después del código de área de 2 a 4 dígitos).
    if (d.length === 12) {
      for (const area of [2, 3, 4]) if (d.slice(area, area + 2) === '15') { d = d.slice(0, area) + d.slice(area + 2); break; }
    }
    if (d.length === 10) d = '549' + d;
  }
  return d.length >= 10 && d.length <= 15 ? d : null;
}
const MENSAJE_WHATSAPP = 'Revisá el WhatsApp: con código de área, por ejemplo 381 555 1234.';
// Con ErrorHttp (y no un error de zod) el mensaje llega sin el nombre del campo adelante.
export const whatsapp = z.string().max(30).transform((v) => {
  const n = normalizarWhatsapp(v);
  if (!n) throw new ErrorHttp(400, MENSAJE_WHATSAPP);
  return n;
});

const esquemaRegistro = z.object({
  email: z.string().trim().toLowerCase().email('El email no es válido.').max(200),
  nombre,
  apellido: nombre,
  password,
  pais: z.string().trim().max(80).optional(),
  canal: z.string().trim().regex(/^[a-z0-9_-]{2,30}$/).optional().catch(undefined),
});

ruta('POST', '/api/auth/registro', { limite: { max: 8, ventanaSeg: 3600 } }, async (c: Ctx) => {
  const d = esquemaRegistro.parse(c.body);
  if (await q1('select 1 from usuarios where email = $1', [d.email])) {
    throw new ErrorHttp(409, 'Ya existe una cuenta con ese email. Ingresá o recuperá tu contraseña.');
  }
  const u = await q1(
    `insert into usuarios (email, nombre, apellido, password_hash, pais, canal) values ($1, $2, $3, $4, $5, $6) returning id`,
    [d.email, d.nombre, d.apellido, await hashearPassword(d.password), d.pais || null, d.canal ?? null],
  );
  await correoVerificacion(d.email, d.nombre, await crearTokenEmail(u.id, 'verificar', 48));
  await abrirSesion(c, u.id);
  return { usuario: await usuarioPublico(u.id) };
});

ruta('POST', '/api/auth/ingresar', {}, async (c: Ctx) => {
  const d = z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().max(200) }).parse(c.body);
  // Tope por IP y por cuenta: frena la fuerza bruta sin bloquear a todo un edificio.
  limitar(`ingresar-ip|${c.ip}`, 30, 900);
  limitar(`ingresar-email|${d.email}`, 8, 900);
  const u = await q1('select id, password_hash, activo from usuarios where email = $1', [d.email]);
  const ok = await verificarPassword(d.password, u?.password_hash ?? (await HASH_SEÑUELO));
  if (!u || !ok) throw new ErrorHttp(401, 'Email o contraseña incorrectos.');
  if (!u.activo) throw new ErrorHttp(403, 'Esta cuenta está deshabilitada. Escribinos si creés que es un error.');
  await abrirSesion(c, u.id);
  return { usuario: await usuarioPublico(u.id) };
});

ruta('POST', '/api/auth/salir', {}, async (c: Ctx) => {
  if (c.sesionId) await q('delete from sesiones where id = $1', [c.sesionId]);
  ponerCookieSesion(c.res, null);
});

ruta('GET', '/api/auth/yo', {}, (c: Ctx) => ({ usuario: c.usuario, capacidades: capacidades() }));

ruta('POST', '/api/auth/verificar', { limite: { max: 20, ventanaSeg: 900 } }, async (c: Ctx) => {
  const { token } = z.object({ token: z.string().min(20).max(200) }).parse(c.body);
  const t = await q1(
    `update tokens_email set usado_at = now()
      where token_hash = $1 and tipo = 'verificar' and usado_at is null and expira_at > now()
      returning usuario_id`,
    [sha256(token)],
  );
  if (!t) throw new ErrorHttp(400, 'El enlace venció o ya fue usado. Pedí uno nuevo desde tu cuenta.');
  await q('update usuarios set email_verificado_at = coalesce(email_verificado_at, now()) where id = $1', [t.usuario_id]);
  return { ok: true };
});

ruta('POST', '/api/auth/reenviar-verificacion', { acceso: 'usuario', limite: { max: 4, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  if (c.usuario.email_verificado) return { ok: true };
  await correoVerificacion(c.usuario.email, c.usuario.nombre, await crearTokenEmail(c.usuario.id, 'verificar', 48));
});

ruta('POST', '/api/auth/recuperar', { limite: { max: 5, ventanaSeg: 3600 } }, async (c: Ctx) => {
  const { email } = z.object({ email: z.string().trim().toLowerCase().email().max(200) }).parse(c.body);
  const u = await q1('select id, nombre from usuarios where email = $1 and activo', [email]);
  if (u) await correoRecuperacion(email, u.nombre, await crearTokenEmail(u.id, 'recuperar', 1));
  // Misma respuesta exista o no la cuenta: no revelamos quién está registrado.
  return { ok: true };
});

ruta('POST', '/api/auth/restablecer', { limite: { max: 10, ventanaSeg: 900 } }, async (c: Ctx) => {
  const d = z.object({ token: z.string().min(20).max(200), password }).parse(c.body);
  const t = await q1(
    `update tokens_email set usado_at = now()
      where token_hash = $1 and tipo = 'recuperar' and usado_at is null and expira_at > now()
      returning usuario_id`,
    [sha256(d.token)],
  );
  if (!t) throw new ErrorHttp(400, 'El enlace venció o ya fue usado. Pedí uno nuevo.');
  // Llegó por un enlace enviado a su casilla: el email queda confirmado. Las sesiones viejas se cierran.
  await q(
    'update usuarios set password_hash = $2, email_verificado_at = coalesce(email_verificado_at, now()) where id = $1',
    [t.usuario_id, await hashearPassword(d.password)],
  );
  await q('delete from sesiones where usuario_id = $1', [t.usuario_id]);
  await abrirSesion(c, t.usuario_id);
  return { usuario: await usuarioPublico(t.usuario_id) };
});

ruta('PATCH', '/api/auth/perfil', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  if (esCuentaDemo(c.usuario.email)) throw new ErrorHttp(403, 'Las cuentas de prueba son compartidas: no se pueden modificar.');
  const d = z.object({ nombre, apellido: nombre, pais: z.string().trim().max(80).nullish(), recordatorios: z.boolean().optional(), novedades: z.boolean().optional(), whatsapp: z.union([z.literal(''), whatsapp]).optional() }).parse(c.body);
  await q('update usuarios set nombre = $2, apellido = $3, pais = $4, sin_recordatorios = coalesce(not $5::boolean, sin_recordatorios) where id = $1',
    [c.usuario.id, d.nombre, d.apellido, d.pais || null, d.recordatorios ?? null]);
  if (d.whatsapp !== undefined) await q('update usuarios set whatsapp = $2 where id = $1', [c.usuario.id, d.whatsapp || null]);
  if (d.novedades !== undefined) await q('update usuarios set sin_novedades = $2 where id = $1', [c.usuario.id, !d.novedades]);
  return { usuario: await usuarioPublico(c.usuario.id) };
});

// Solo el WhatsApp: lo pide el aula de los cursos en vivo y la compra.
ruta('PUT', '/api/auth/whatsapp', { acceso: 'usuario', limite: { max: 20, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  if (esCuentaDemo(c.usuario.email)) throw new ErrorHttp(403, 'Las cuentas de prueba son compartidas: no se pueden modificar.');
  const d = z.object({ whatsapp }).parse(c.body);
  await q('update usuarios set whatsapp = $2 where id = $1', [c.usuario.id, d.whatsapp]);
  return { usuario: await usuarioPublico(c.usuario.id) };
});

ruta('POST', '/api/auth/password', { acceso: 'usuario', limite: { max: 10, ventanaSeg: 900 } }, async (c: CtxUsuario) => {
  if (esCuentaDemo(c.usuario.email)) throw new ErrorHttp(403, 'Las cuentas de prueba son compartidas: no se pueden modificar.');
  const d = z.object({ actual: z.string().max(200), nueva: password }).parse(c.body);
  const u = await q1('select password_hash from usuarios where id = $1', [c.usuario.id]);
  if (!(await verificarPassword(d.actual, u.password_hash))) throw new ErrorHttp(400, 'La contraseña actual no coincide.');
  await q('update usuarios set password_hash = $2 where id = $1', [c.usuario.id, await hashearPassword(d.nueva)]);
  // Cierra las demás sesiones; la actual sigue.
  await q('delete from sesiones where usuario_id = $1 and id <> $2', [c.usuario.id, c.sesionId]);
});

// ---------------------------------------------------------------------------
// Acceso de prueba: se elige un rol y se entra, sin contraseña (ACCESO_DEMO=1).
// Son dos cuentas compartidas por quien esté probando; no pueden cambiar su clave,
// sus datos, ni tocar a otros usuarios.
// ---------------------------------------------------------------------------

const DOMINIO_DEMO = '@cursos.demo';
export const esCuentaDemo = (email: string) => email.endsWith(DOMINIO_DEMO);

const CUENTAS_DEMO = {
  admin: { email: `admin${DOMINIO_DEMO}`, nombre: 'Admin', apellido: 'de prueba' },
  alumno: { email: `alumno${DOMINIO_DEMO}`, nombre: 'Alumno', apellido: 'de prueba' },
} as const;

ruta('POST', '/api/auth/demo', { limite: { max: 40, ventanaSeg: 600 } }, async (c: Ctx) => {
  if (!config.accesoDemo) throw new ErrorHttp(404, 'No existe.');
  const { rol } = z.object({ rol: z.enum(['admin', 'alumno']) }).parse(c.body);
  const cuenta = CUENTAS_DEMO[rol];
  // La contraseña es al azar y nadie la conoce: a estas cuentas solo se entra por acá.
  const u = await q1(
    `insert into usuarios (email, nombre, apellido, password_hash, rol, pais, email_verificado_at)
     values ($1, $2, $3, $4, $5, 'Argentina', now())
     on conflict (email) do update set rol = excluded.rol, activo = true returning id`,
    [cuenta.email, cuenta.nombre, cuenta.apellido, await hashearPassword(nuevoToken()), rol],
  );
  if (c.sesionId) await q('delete from sesiones where id = $1', [c.sesionId]);
  await abrirSesion(c, u.id);
  return { usuario: await usuarioPublico(u.id) };
});

// Solo desarrollo: las pruebas automáticas leen de acá los enlaces de los correos.
if (!PRODUCCION) {
  ruta('GET', '/api/dev/correos', {}, () => ({ correos: correosDev }));
}

/** Crea el primer administrador con ADMIN_EMAIL / ADMIN_PASSWORD si todavía no hay ninguno. */
export async function asegurarAdmin() {
  if (await q1(`select 1 from usuarios where rol = 'admin'`)) return;
  if (!config.adminEmail || config.adminPassword.length < 8) {
    console.warn('[auth] no hay administrador: definí ADMIN_EMAIL y ADMIN_PASSWORD (8 caracteres o más) y reiniciá.');
    return;
  }
  await q(
    `insert into usuarios (email, nombre, apellido, password_hash, rol, email_verificado_at)
     values ($1, 'Admin', 'Estudio', $2, 'admin', now())
     on conflict (email) do update set rol = 'admin', email_verificado_at = coalesce(usuarios.email_verificado_at, now())`,
    [config.adminEmail.toLowerCase(), await hashearPassword(config.adminPassword)],
  );
  console.log(`[auth] administrador creado: ${config.adminEmail}`);
}

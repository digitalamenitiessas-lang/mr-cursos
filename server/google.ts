// Ingreso con Google (OAuth 2.0 con PKCE). Un toque y la cuenta queda con el email confirmado.
//
//   GET /api/auth/google?volver=/curso/x  → redirige al selector de cuentas de Google
//   GET /api/auth/google/callback          → Google vuelve acá; se abre la sesión y se vuelve a «volver»
//
// En Google Cloud, el cliente OAuth (Aplicación web) tiene que tener como URI de redireccionamiento
// autorizado exactamente `${APP_URL}/api/auth/google/callback`.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { ruta, agregarCookie, leerCookie, limitar, type Ctx } from './http';
import { q, q1 } from './db';
import { config } from './config';
import { abrirSesion, hashearPassword } from './auth';

const COOKIE_GOOGLE = 'mrc_google';
const MINUTOS_FLUJO = 10;

const callbackUrl = () => `${config.appUrl}/api/auth/google/callback`;

/** Solo direcciones internas, como en el frontend. */
function volverSeguro(v: string | null | undefined): string {
  return v && v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') ? v.slice(0, 300) : '/mis-cursos';
}

function redirigir(c: Ctx, destino: string) {
  c.res.statusCode = 302;
  c.res.setHeader('Location', destino);
  c.res.setHeader('Cache-Control', 'no-store');
  c.res.end();
}

const conError = (mensaje: string) => `/ingresar?error=${encodeURIComponent(mensaje)}`;

ruta('GET', '/api/auth/google', {}, (c: Ctx) => {
  if (!config.googleClientId || !config.googleClientSecret) return redirigir(c, conError('El ingreso con Google no está disponible.'));
  limitar(`google-ip|${c.ip}`, 30, 600);
  const state = randomBytes(24).toString('base64url');
  const verificador = randomBytes(32).toString('base64url');
  const desafio = createHash('sha256').update(verificador).digest('base64url');
  const volver = volverSeguro(c.url.searchParams.get('volver'));
  const flujo = Buffer.from(JSON.stringify({ state, verificador, volver })).toString('base64url');
  agregarCookie(c.res, COOKIE_GOOGLE, flujo, MINUTOS_FLUJO * 60);

  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: callbackUrl(),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: desafio,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  redirigir(c, url.toString());
});

interface DatosGoogle { sub: string; email: string; email_verified?: boolean; given_name?: string; family_name?: string; name?: string; aud: string; iss: string; exp: number }

function iguales(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

ruta('GET', '/api/auth/google/callback', {}, async (c: Ctx) => {
  const p = c.url.searchParams;
  let flujo: { state: string; verificador: string; volver: string } | null = null;
  try {
    const crudo = leerCookie(c.req, COOKIE_GOOGLE);
    flujo = crudo ? JSON.parse(Buffer.from(crudo, 'base64url').toString('utf8')) : null;
  } catch { flujo = null; }
  agregarCookie(c.res, COOKIE_GOOGLE, null, 0);

  if (p.get('error')) return redirigir(c, conError('No se completó el ingreso con Google.'));
  const code = p.get('code');
  const state = p.get('state') || '';
  if (!flujo || !code || !iguales(state, flujo.state)) {
    return redirigir(c, conError('El ingreso con Google venció. Probá de nuevo.'));
  }

  // Canje del código: el id_token llega directo de Google por TLS y con nuestra clave, así que alcanza con
  // controlar emisor, destinatario y vencimiento (no hace falta verificar la firma).
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      redirect_uri: callbackUrl(),
      grant_type: 'authorization_code',
      code_verifier: flujo.verificador,
    }),
  });
  const tokens: any = await r.json().catch(() => ({}));
  if (!r.ok || typeof tokens.id_token !== 'string') {
    console.error('[google] canje fallido:', r.status, tokens?.error, tokens?.error_description);
    return redirigir(c, conError('Google no confirmó el ingreso. Probá de nuevo.'));
  }
  let d: DatosGoogle;
  try {
    d = JSON.parse(Buffer.from(tokens.id_token.split('.')[1], 'base64url').toString('utf8'));
  } catch {
    return redirigir(c, conError('Google no confirmó el ingreso. Probá de nuevo.'));
  }
  const emisorOk = d.iss === 'https://accounts.google.com' || d.iss === 'accounts.google.com';
  if (!emisorOk || d.aud !== config.googleClientId || d.exp * 1000 < Date.now() || !d.sub) {
    return redirigir(c, conError('Google no confirmó el ingreso. Probá de nuevo.'));
  }
  if (!d.email || d.email_verified !== true) {
    return redirigir(c, conError('Tu cuenta de Google no tiene el email confirmado. Ingresá con email y contraseña.'));
  }
  const email = d.email.trim().toLowerCase();

  let u = await q1('select id, activo, email_verificado_at from usuarios where google_sub = $1', [d.sub]);
  if (!u) {
    const existente = await q1('select id, activo, email_verificado_at, google_sub from usuarios where email = $1', [email]);
    if (existente?.google_sub && existente.google_sub !== d.sub) {
      return redirigir(c, conError('Ese email ya está asociado a otra cuenta de Google.'));
    }
    if (existente) {
      // Si la cuenta nunca confirmó el email, quien la creó pudo no ser el dueño: se anula su contraseña
      // y se cierran sus sesiones. Desde ahora entra con Google (o recupera la contraseña por mail).
      if (!existente.email_verificado_at) {
        await q('update usuarios set password_hash = $2 where id = $1', [existente.id, await hashearPassword(randomBytes(24).toString('hex'))]);
        await q('delete from sesiones where usuario_id = $1', [existente.id]);
      }
      await q(
        'update usuarios set google_sub = $2, email_verificado_at = coalesce(email_verificado_at, now()) where id = $1',
        [existente.id, d.sub],
      );
      u = existente;
    } else {
      const partes = (d.name || '').trim().split(/\s+/);
      const nombre = (d.given_name || partes[0] || email.split('@')[0]).slice(0, 80);
      const apellido = (d.family_name || partes.slice(1).join(' ') || '').slice(0, 80);
      u = await q1(
        `insert into usuarios (email, nombre, apellido, password_hash, google_sub, email_verificado_at)
         values ($1, $2, $3, $4, $5, now()) returning id, activo`,
        [email, nombre, apellido, await hashearPassword(randomBytes(24).toString('hex')), d.sub],
      );
    }
  }
  if (!u.activo) return redirigir(c, conError('Esta cuenta está deshabilitada. Escribinos si creés que es un error.'));

  if (c.sesionId) await q('delete from sesiones where id = $1', [c.sesionId]);
  await abrirSesion(c, u.id);
  redirigir(c, volverSeguro(flujo.volver));
});

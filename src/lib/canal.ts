// Por dónde llegó la persona (hoy: el link de Instagram) y si está dentro del navegador de una app.

const CLAVE = 'mr-cursos-canal';

/** Guarda el canal si la dirección trae ?desde=ig. Dura toda la visita y queda para el registro. */
export function anotarCanal(params: URLSearchParams): void {
  const desde = params.get('desde');
  if (desde && /^[a-z0-9_-]{2,30}$/.test(desde)) {
    try { localStorage.setItem(CLAVE, desde); sessionStorage.setItem(CLAVE, desde); } catch { /* modo privado */ }
  }
}

/** Canal de esta visita (sessionStorage): sirve para mostrar el mensaje del voto solo a quien entró por el link. */
export function canalDeLaVisita(): string | null {
  try { return sessionStorage.getItem(CLAVE); } catch { return null; }
}

/** Canal guardado (localStorage): se manda al crear la cuenta, aunque haya vuelto otro día. */
export function canalGuardado(): string | null {
  try { return localStorage.getItem(CLAVE); } catch { return null; }
}

/** Navegador interno de Instagram o Facebook: ahí Google no deja iniciar sesión. */
export function enNavegadorDeApp(): boolean {
  return typeof navigator !== 'undefined' && /Instagram|FBAN|FBAV|FB_IAB|Threads/i.test(navigator.userAgent);
}

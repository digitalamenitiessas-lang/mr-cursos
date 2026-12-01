// Único punto de entrada a la API. La sesión viaja en una cookie HttpOnly: acá no se maneja ningún token.

export class ErrorApi extends Error {
  constructor(public status: number, mensaje: string, public codigo?: string) {
    super(mensaje);
  }
}

export async function api<T = any>(camino: string, opciones: { metodo?: string; body?: unknown } = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${camino}`, {
      method: opciones.metodo ?? (opciones.body !== undefined ? 'POST' : 'GET'),
      headers: opciones.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: opciones.body !== undefined ? JSON.stringify(opciones.body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ErrorApi(0, 'No hay conexión con el servidor. Revisá tu internet y probá de nuevo.');
  }
  const datos = await r.json().catch(() => null);
  if (!r.ok) throw new ErrorApi(r.status, datos?.error || 'Ocurrió un error inesperado.', datos?.codigo);
  return datos as T;
}

export const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : 'Ocurrió un error inesperado.');

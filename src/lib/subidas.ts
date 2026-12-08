// Subidas de videos y archivos desde el panel. Viven fuera de los componentes: si se cierra el editor de
// una clase o se cambia de pestaña del panel, la subida sigue. Van de a una por vez y por partes de 8 MB,
// con reintentos: un corte de conexión no obliga a empezar de nuevo.

import { useSyncExternalStore } from 'react';
import { api, mensajeDe } from './api';

export interface ArchivoServidor {
  id: string; tipo: 'video' | 'adjunto'; nombre: string; bytes: number; recibidos: number;
  estado: 'subiendo' | 'procesando' | 'listo' | 'error'; duracion_seg: number | null; error: string | null;
  clase_id: string | null; avance: number | null;
  transcripcion_estado?: 'pendiente' | 'procesando' | 'listo' | 'error' | 'sin_clave' | null; subtitulos?: boolean; liviano?: boolean;
}

export interface Subida {
  clave: string;
  claseId: string;
  tipo: 'video' | 'adjunto';
  nombre: string;
  bytes: number;
  enviados: number;
  estado: 'esperando' | 'subiendo' | 'listo' | 'error';
  error?: string;
}

let subidas: Subida[] = [];
const oyentes = new Set<() => void>();
const avisar = () => { subidas = [...subidas]; oyentes.forEach((o) => o()); };
const archivos = new Map<string, File>();
const alTerminar = new Set<() => void>();

function cambiar(clave: string, datos: Partial<Subida>) {
  subidas = subidas.map((s) => (s.clave === clave ? { ...s, ...datos } : s));
  avisar();
}

let corriendo = false;
async function procesarCola() {
  if (corriendo) return;
  corriendo = true;
  try {
    for (;;) {
      const s = subidas.find((x) => x.estado === 'esperando');
      if (!s) break;
      const archivo = archivos.get(s.clave)!;
      cambiar(s.clave, { estado: 'subiendo' });
      try {
        await subir(s, archivo);
        cambiar(s.clave, { estado: 'listo', enviados: s.bytes });
        archivos.delete(s.clave);
        alTerminar.forEach((f) => f());
        // Las terminadas se van solas de la lista al rato.
        setTimeout(() => { subidas = subidas.filter((x) => x.clave !== s.clave); avisar(); }, 6000);
      } catch (e) {
        cambiar(s.clave, { estado: 'error', error: mensajeDe(e) });
      }
    }
  } finally {
    corriendo = false;
  }
}

async function subir(s: Subida, archivo: File) {
  const { archivo: a, parte } = await api<{ archivo: ArchivoServidor; parte: number }>('/admin/archivos', {
    body: { tipo: s.tipo, clase_id: s.claseId, nombre: archivo.name, bytes: archivo.size },
  });
  let desde = a.recibidos;
  while (desde < archivo.size) {
    const trozo = archivo.slice(desde, Math.min(archivo.size, desde + parte));
    let intento = 0;
    for (;;) {
      try {
        const r = await fetch(`/api/admin/archivos/${a.id}/parte?desde=${desde}`, {
          method: 'PUT', body: trozo, credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' },
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
          // Si el servidor ya tenía más de lo que creíamos (respuesta perdida), seguimos desde ahí.
          const esperado = /empieza en (\d+)/.exec(d.error ?? '');
          if (r.status === 409 && esperado) { desde = Number(esperado[1]); break; }
          throw new Error(d.error || `Error ${r.status}`);
        }
        desde = d.archivo.recibidos;
        break;
      } catch (e) {
        if (++intento >= 5) throw e;
        await new Promise((ok) => setTimeout(ok, 1500 * intento));
      }
    }
    cambiar(s.clave, { enviados: desde });
  }
}

/** Agrega archivos a la cola de subida de una clase. */
export function subirArchivos(claseId: string, tipo: 'video' | 'adjunto', lista: File[]) {
  for (const archivo of lista) {
    const clave = `${claseId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    archivos.set(clave, archivo);
    subidas = [...subidas, { clave, claseId, tipo, nombre: archivo.name, bytes: archivo.size, enviados: 0, estado: 'esperando' }];
  }
  avisar();
  void procesarCola();
}

export function reintentar(clave: string) {
  if (!archivos.has(clave)) return;
  cambiar(clave, { estado: 'esperando', error: undefined });
  void procesarCola();
}

export function descartar(clave: string) {
  archivos.delete(clave);
  subidas = subidas.filter((s) => s.clave !== clave);
  avisar();
}

export function useSubidas(): Subida[] {
  return useSyncExternalStore((o) => { oyentes.add(o); return () => oyentes.delete(o); }, () => subidas);
}

/** Avisa cada vez que termina una subida (para recargar el curso). */
export function alTerminarSubida(f: () => void) {
  alTerminar.add(f);
  return () => alTerminar.delete(f);
}

export const hayActivas = () => subidas.some((s) => s.estado === 'esperando' || s.estado === 'subiendo');

// Cerrar la pestaña con una subida en curso la corta: el navegador pregunta antes.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => { if (hayActivas()) { e.preventDefault(); e.returnValue = ''; } });
}

export function tamano(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** «Clase 3 - Contratos (final).mp4» → «Clase 3 - Contratos (final)». */
export function tituloDeArchivo(nombre: string): string {
  // «03 - Cierre_del_curso.mp4» → «Cierre del curso»: el número de orden lo da el lugar en el temario.
  const t = nombre.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').replace(/^\s*(clase\s*)?\d+\s*[-.)–]\s*/i, '').replace(/\s+/g, ' ').trim().slice(0, 200);
  return t ? t[0].toUpperCase() + t.slice(1) : 'Clase nueva';
}

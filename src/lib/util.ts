import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...clases: ClassValue[]) => twMerge(clsx(clases));

export function usd(centavos: number): string {
  const n = centavos / 100;
  return `US$ ${n.toLocaleString('es-AR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

export function ars(centavos: number): string {
  const n = centavos / 100;
  return `$ ${n.toLocaleString('es-AR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

export function dinero(centavos: number, moneda: string): string {
  return moneda === 'USD' ? usd(centavos) : ars(centavos);
}

export interface Precio { es_gratis: boolean; precio_usd_centavos: number; precio_ars_centavos: number; precio_lista_ars_centavos?: number; cuotas_sin_interes?: number; descuento_hasta?: string | null }

/** «Quedan 26 lugares» o «Cupo completo»: cupo menos inscripciones activas, calculado en el servidor. Solo en vivo y con cupo. */
export function lugaresTexto(c: { modalidad?: string; cupo?: number | null; cupo_completo?: boolean; lugares_libres?: number | null; proximamente?: boolean }): string | null {
  if (c.modalidad !== 'en_vivo' || !c.cupo || c.proximamente || c.lugares_libres == null) return null;
  if (c.cupo_completo || c.lugares_libres <= 0) return 'Cupo completo';
  return c.lugares_libres === 1 ? 'Queda 1 lugar' : `Quedan ${c.lugares_libres} lugares`;
}

/** «15 de diciembre»: último día del descuento (vence a las 00:00 del día siguiente, hora de Argentina). */
export function hastaDescuento(c: Precio, corto = false): string | null {
  if (!c.descuento_hasta) return null;
  const ultimo = new Date(new Date(c.descuento_hasta).getTime() - 1);
  return ultimo.toLocaleDateString('es-AR', corto ? { day: 'numeric', month: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' } : { day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' });
}

/** Descuento en pesos para mostrar: el precio de antes (tachado) y el porcentaje. Null si no hay. */
export function descuento(c: Precio): { antes: number; porcentaje: number; ahorro: number } | null {
  const antes = c.precio_lista_ars_centavos ?? 0;
  if (c.es_gratis || !c.precio_ars_centavos || antes <= c.precio_ars_centavos) return null;
  return { antes, porcentaje: Math.round((1 - c.precio_ars_centavos / antes) * 100), ahorro: antes - c.precio_ars_centavos };
}

/** «3 cuotas sin interés de $ 26.667», si el curso las ofrece en pesos. */
export function cuotasTexto(c: Precio): string | null {
  const n = c.cuotas_sin_interes ?? 0;
  if (c.es_gratis || !n || !c.precio_ars_centavos) return null;
  return `${n} cuotas sin interés de ${ars(Math.ceil(c.precio_ars_centavos / n / 100) * 100)}`;
}

export function precioTexto(c: Precio): string {
  if (c.es_gratis) return 'Gratis';
  return [c.precio_ars_centavos ? ars(c.precio_ars_centavos) : null, c.precio_usd_centavos ? usd(c.precio_usd_centavos) : null]
    .filter(Boolean)
    .join(' · ');
}

export function duracion(minutos: number): string {
  if (!minutos) return '';
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export const fecha = (iso: string) =>
  new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });

export const fechaCorta = (iso: string) =>
  new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });

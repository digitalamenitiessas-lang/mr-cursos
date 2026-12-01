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

export interface Precio { es_gratis: boolean; precio_usd_centavos: number; precio_ars_centavos: number }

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

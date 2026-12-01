import { useEffect, useState, type ReactNode } from 'react';
import { Loader2, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/util';
import { mensajeDe } from '@/lib/api';

export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground" role="status">
      <Loader2 className="h-4 w-4 animate-spin" /> {texto}
    </div>
  );
}

export function Aviso({ tipo = 'error', children, className }: { tipo?: 'error' | 'info' | 'exito'; children: ReactNode; className?: string }) {
  const estilos = {
    error: 'border-destructive/30 bg-destructive/5 text-destructive',
    info: 'border-accent/30 bg-accent/5 text-navy-medium',
    exito: 'border-exito/30 bg-exito/5 text-exito',
  }[tipo];
  return (
    <div role={tipo === 'error' ? 'alert' : 'status'} className={cn('flex items-start gap-2 rounded-md border px-3 py-2.5 text-sm', estilos, className)}>
      {tipo === 'error' && <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Campo({ rotulo, ayuda, children }: { rotulo: string; ayuda?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="rotulo">{rotulo}</span>
      {children}
      {ayuda && <span className="mt-1 block text-xs text-muted-foreground">{ayuda}</span>}
    </label>
  );
}

export function Barra({ valor, className }: { valor: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(valor)));
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-muted', className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Vacio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="tarjeta px-6 py-12 text-center">
      <p className="font-semibold">{titulo}</p>
      {children && <div className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

/** Carga datos al montar y cuando cambian las dependencias. */
export function useDatos<T>(cargar: () => Promise<T>, deps: unknown[] = []) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [vuelta, setVuelta] = useState(0);

  useEffect(() => {
    let vigente = true;
    setCargando(true);
    cargar()
      .then((d) => { if (vigente) { setDatos(d); setError(null); } })
      .catch((e) => { if (vigente) setError(mensajeDe(e)); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, vuelta]);

  return { datos, error, cargando, recargar: () => setVuelta((v) => v + 1), setDatos };
}

/** Texto plano con saltos de línea y enlaces clicables (el material de las clases no admite HTML). */
export function Texto({ children, className }: { children: string; className?: string }) {
  const partes = children.split(/(https?:\/\/[^\s<>"]+)/g);
  return (
    <div className={cn('whitespace-pre-wrap break-words leading-relaxed', className)}>
      {partes.map((p, i) =>
        /^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="enlace">{p}</a> : p,
      )}
    </div>
  );
}

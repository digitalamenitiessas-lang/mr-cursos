import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { Loader2, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/util';
import { mensajeDe } from '@/lib/api';

export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <div className="flex animate-fade-in items-center justify-center gap-2.5 py-24 text-sm font-semibold text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin text-accent" /> {texto}
    </div>
  );
}

export function Aviso({ tipo = 'error', children, className }: { tipo?: 'error' | 'info' | 'exito'; children: ReactNode; className?: string }) {
  const estilos = {
    error: 'border-destructive/30 bg-destructive/5 text-destructive',
    info: 'border-accent/30 bg-accent/10 text-foreground/80',
    exito: 'border-exito/30 bg-exito/5 text-exito',
  }[tipo];
  return (
    <div role={tipo === 'error' ? 'alert' : 'status'} className={cn('flex items-start gap-2 rounded-xl border-2 px-4 py-3 text-sm font-medium', estilos, className)}>
      {tipo === 'error' && <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Sello animado para los momentos de resultado: el círculo entra, lanza una onda y el trazo se dibuja. */
export function Sello({ tipo, className }: { tipo: 'exito' | 'error' | 'espera'; className?: string }) {
  const color = { exito: 'bg-exito text-white', error: 'bg-destructive text-white', espera: 'bg-accent text-white' }[tipo];
  const onda = { exito: 'bg-exito', error: 'bg-destructive', espera: 'bg-accent' }[tipo];
  return (
    <div className={cn('relative mx-auto h-20 w-20', className)} aria-hidden>
      <span className={cn('absolute inset-0 animate-onda rounded-full', onda)} />
      <span className={cn('absolute inset-0 animate-onda rounded-full [animation-delay:0.6s]', onda)} />
      <span className={cn('relative flex h-full w-full animate-scale-in items-center justify-center rounded-full shadow-strong', color)}>
        <svg viewBox="0 0 24 24" className="h-10 w-10" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
          {tipo === 'exito' && <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} strokeDasharray={1} strokeDashoffset={1} className="animate-trazo" />}
          {tipo === 'error' && <path d="M7 7l10 10M17 7L7 17" pathLength={1} strokeDasharray={1} strokeDashoffset={1} className="animate-trazo" />}
          {tipo === 'espera' && <path d="M12 7v5l3.5 2" pathLength={1} strokeDasharray={1} strokeDashoffset={1} className="animate-trazo" />}
        </svg>
      </span>
    </div>
  );
}

/** Pestañas en píldora: la activa queda elevada sobre una pista gris. */
export function Pestanas<T extends string>({ opciones, activa, alCambiar, className }: {
  opciones: ReadonlyArray<{ id: T; texto: string; icono?: ComponentType<{ className?: string }>; cuenta?: number }>;
  activa: T;
  alCambiar: (id: T) => void;
  className?: string;
}) {
  return (
    <div className={cn('max-w-full overflow-x-auto', className)}>
      <div className="inline-flex gap-1 rounded-2xl bg-foreground/[0.06] p-1.5" role="tablist">
        {opciones.map(({ id, texto, icono: Icono, cuenta }) => (
          <button key={id} type="button" role="tab" aria-selected={id === activa} onClick={() => alCambiar(id)}
            className={cn('flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-bold transition-all duration-300',
              id === activa ? 'bg-card text-foreground shadow-medium' : 'text-muted-foreground hover:text-foreground')}>
            {Icono && <Icono className={cn('h-4 w-4 transition-colors', id === activa && 'text-accent')} />}
            {texto}
            {cuenta !== undefined && <span className={cn('rounded-full px-1.5 text-[11px] font-black', id === activa ? 'bg-accent/15 text-accent' : 'bg-foreground/10')}>{cuenta}</span>}
          </button>
        ))}
      </div>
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
    <div className={cn('h-2 w-full overflow-hidden rounded-full bg-foreground/10', className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-gradient-to-r from-[#4c93b5] to-[#66accc] transition-all duration-1000 ease-out" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Vacio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="animate-fade-in-up rounded-4xl border-2 border-dashed border-foreground/15 bg-card/60 px-6 py-16 text-center">
      <p className="text-lg font-black">{titulo}</p>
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

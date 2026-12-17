// Paso a paso de un encuentro en vivo: qué hacemos, un botón por IA que copia el pedido y abre la pantalla
// justa, la guía del estudio y «Lo hice» para que el docente vea cuántos van. Cada alumno elige su IA
// (queda guardada en el navegador) y esa aparece primero. Lo usan el aula, la página del QR y el modo clase.

import { lazy, Suspense, useEffect, useState } from 'react';
import { BookOpen, Wand2, Check, CheckCircle2, ChevronDown, ClipboardCheck, Copy, ExternalLink, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/util';
import { BotonGuardarEnCaja } from '@/components/caja';

// El armador se carga recién cuando alguien lo abre.
const ArmadorCotio = lazy(() => import('@/components/cotio').then((m) => ({ default: m.ArmadorCotio })));
const esCotio = (pedido: string) => (pedido.match(/^(contexto|objeto|tarea|input|output)\s*:/gim) ?? []).length >= 3;

export type IAEnlace = 'claude' | 'chatgpt' | 'gemini' | 'otro';
export interface EnlacePaso { ia: IAEnlace; texto: string; url: string }
export interface Paso {
  id: string; modulo_id: string; orden: number; titulo: string; texto: string; pedido: string; enlaces: EnlacePaso[]; guia_url: string | null;
  /** «Controlá tu respuesta»: un control por línea, para revisar solo después de hacer el paso. */
  control?: string;
  /** Solo en Modo clase: cuántos marcaron «Lo hice». */
  hechos?: number;
}

export const NOMBRE_IA: Record<IAEnlace, string> = { claude: 'Claude', chatgpt: 'ChatGPT', gemini: 'Gemini', otro: 'Otro' };

// Un color por IA para reconocer el botón de un vistazo (sin logos de terceros).
const COLOR_IA: Record<IAEnlace, string> = {
  claude: 'bg-[#c96442] hover:bg-[#b4583a] text-white',
  chatgpt: 'bg-[#10a37f] hover:bg-[#0e8f6f] text-white',
  gemini: 'bg-[#4b7bec] hover:bg-[#3d6bd8] text-white',
  otro: 'bg-foreground/10 hover:bg-foreground/15 text-foreground',
};
const TEXTO_IA: Record<IAEnlace, string> = { claude: 'text-[#c96442]', chatgpt: 'text-[#10a37f]', gemini: 'text-[#4b7bec]', otro: 'text-foreground' };

// ---------------------------------------------------------------------------
// La IA de cada alumno
// ---------------------------------------------------------------------------

export type MiIA = Exclude<IAEnlace, 'otro'> | 'todas';
const OPCIONES: MiIA[] = ['claude', 'chatgpt', 'gemini', 'todas'];
const CLAVE = 'mr-cursos:mi-ia';

function leerMiIA(): MiIA {
  try {
    const v = localStorage.getItem(CLAVE) as MiIA | null;
    return v && OPCIONES.includes(v) ? v : 'todas';
  } catch {
    return 'todas';
  }
}

/** La IA elegida, compartida entre todos los bloques de la página (y guardada para la próxima clase). */
export function useMiIA(): [MiIA, (v: MiIA) => void] {
  const [miIA, setMiIA] = useState<MiIA>(leerMiIA);
  useEffect(() => {
    const alCambiar = () => setMiIA(leerMiIA());
    window.addEventListener('mr-mi-ia', alCambiar);
    return () => window.removeEventListener('mr-mi-ia', alCambiar);
  }, []);
  const elegir = (v: MiIA) => {
    try { localStorage.setItem(CLAVE, v); } catch { /* sin almacenamiento: vale solo para esta página */ }
    setMiIA(v);
    window.dispatchEvent(new Event('mr-mi-ia'));
  };
  return [miIA, elegir];
}

export function ElegirIA({ className }: { className?: string }) {
  const [miIA, elegir] = useMiIA();
  return (
    <div className={cn('flex flex-wrap items-center gap-2 text-xs', className)}>
      <span className="font-bold text-muted-foreground">Uso</span>
      <div className="flex rounded-xl bg-foreground/5 p-1" role="group" aria-label="Qué IA usás">
        {OPCIONES.map((o) => (
          <button key={o} type="button" aria-pressed={miIA === o} onClick={() => elegir(o)}
            className={cn('rounded-lg px-2.5 py-1 font-bold transition-colors', miIA === o ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground')}>
            {o === 'todas' ? 'Todas' : NOMBRE_IA[o]}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Un paso
// ---------------------------------------------------------------------------

function avisarCopiado(ia: Exclude<IAEnlace, 'otro'>) {
  toast.success(`Pedido copiado. Pegalo en ${NOMBRE_IA[ia]} con Ctrl+V (Cmd+V en Mac).`);
}

function CopiarPedido({ texto }: { texto: string }) {
  const [listo, setListo] = useState(false);
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-white/20"
      onClick={() => {
        void navigator.clipboard.writeText(texto).then(() => { setListo(true); window.setTimeout(() => setListo(false), 2500); }).catch(() => {});
      }}
    >
      {listo ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {listo ? 'Copiado' : 'Copiar'}
    </button>
  );
}

function BotonIA({ enlace, pedido, chico }: { enlace: EnlacePaso; pedido: string; chico?: boolean }) {
  // Con pedido, un solo toque: copia el pedido y abre la IA; el alumno solo pega.
  // Los enlaces que no son una IA (un buscador, una página oficial) solo abren.
  const ia = enlace.ia === 'otro' ? null : enlace.ia;
  const conPedido = !!ia && pedido.trim().length > 0;
  const alTocar = () => {
    if (conPedido && ia) void navigator.clipboard.writeText(pedido).then(() => avisarCopiado(ia)).catch(() => {});
  };
  const nombre = enlace.ia === 'otro' ? enlace.texto : NOMBRE_IA[enlace.ia];
  if (chico) {
    return (
      <a href={enlace.url} target="_blank" rel="noopener noreferrer" onClick={alTocar}
        className={cn('inline-flex items-center gap-1 font-bold underline-offset-4 hover:underline', TEXTO_IA[enlace.ia])}>
        {nombre} <ExternalLink className="h-3 w-3" />
      </a>
    );
  }
  return (
    <a href={enlace.url} target="_blank" rel="noopener noreferrer" onClick={alTocar}
      className={cn('inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black transition-colors', COLOR_IA[enlace.ia])}>
      {conPedido ? <>Copiar y abrir {nombre}</> : enlace.texto} <ExternalLink className="h-3.5 w-3.5" />
    </a>
  );
}

/** Abre el armador COTIO con el pedido del paso, para que cada uno lo adapte a su caso. */
function ArmarCotio({ pedido }: { pedido: string }) {
  const [abierto, setAbierto] = useState(false);
  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)}
        className="inline-flex items-center gap-2 rounded-xl border-2 border-accent/50 px-4 py-2 text-sm font-black text-accent transition-colors hover:bg-accent/10">
        <Wand2 className="h-4 w-4" /> Armalo con COTIO, a tu manera
      </button>
    );
  }
  return <Suspense fallback={<Loader2 className="h-5 w-5 animate-spin text-accent" />}><ArmadorCotio inicial={pedido} /></Suspense>;
}

export interface MarcarPaso { hecho: boolean; alMarcar: (hecho: boolean) => Promise<void> | void }

function LoHice({ hecho, alMarcar }: MarcarPaso) {
  const [ocupado, setOcupado] = useState(false);
  return (
    <button type="button" disabled={ocupado} aria-pressed={hecho}
      onClick={async () => { setOcupado(true); try { await alMarcar(!hecho); } finally { setOcupado(false); } }}
      className={cn('inline-flex items-center gap-2 rounded-xl border-2 px-4 py-2 text-sm font-black transition-colors',
        // El aula es oscura por variables (.dark), no por el modo del sistema: colores que sirven en los dos fondos.
        hecho ? 'border-emerald-500/60 bg-emerald-500/15 text-foreground' : 'border-foreground/15 hover:border-accent hover:text-accent')}>
      {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : hecho ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <Check className="h-4 w-4" />}
      {hecho ? 'Hecho' : 'Lo hice'}
    </button>
  );
}

/** Después de hacer el paso: una lista para controlar la respuesta de la IA por su cuenta (se recuerda en el navegador). */
function ControlRespuesta({ pasoId, control }: { pasoId: string; control: string }) {
  const lineas = control.split('\n').map((l) => l.replace(/^[-•·*]\s*/, '').trim()).filter(Boolean);
  const clave = `mr-cursos:control:${pasoId}`;
  const [marcados, setMarcados] = useState<number[]>(() => {
    try { return JSON.parse(localStorage.getItem(clave) ?? '[]'); } catch { return []; }
  });
  const alternar = (i: number) => {
    const nuevos = marcados.includes(i) ? marcados.filter((x) => x !== i) : [...marcados, i];
    setMarcados(nuevos);
    try { localStorage.setItem(clave, JSON.stringify(nuevos)); } catch { /* sin almacenamiento */ }
  };
  const hechos = lineas.filter((_, i) => marcados.includes(i)).length;
  return (
    <details className="group rounded-2xl border border-accent/30 bg-accent/5 [&_summary::-webkit-details-marker]:hidden">
      <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3">
        <ClipboardCheck className="h-4 w-4 shrink-0 text-accent" />
        <span className="min-w-0 flex-1 text-sm font-black">Controlá tu respuesta</span>
        <span className="text-xs font-bold text-muted-foreground">{hechos} de {lineas.length}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-4 pb-4">
        <p className="text-xs text-muted-foreground">Abrilo cuando tengas la respuesta de tu IA. Revisala punto por punto: lo que no pasa el control no va al cliente.</p>
        <ul className="mt-2.5 space-y-2">
          {lineas.map((l, i) => (
            <li key={i}>
              <label className="flex cursor-pointer gap-2.5 text-sm leading-snug">
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#567f91]" checked={marcados.includes(i)} onChange={() => alternar(i)} />
                <span className={cn(marcados.includes(i) && 'text-muted-foreground line-through decoration-foreground/30')}>{l}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

export function CuerpoPaso({ paso, marcar }: { paso: Paso; marcar?: MarcarPaso }) {
  const [miIA] = useMiIA();
  const propio = miIA === 'todas' ? undefined : paso.enlaces.find((e) => e.ia === miIA);
  const principales = propio ? [propio] : paso.enlaces;
  const otros = propio ? paso.enlaces.filter((e) => e !== propio) : [];

  return (
    <div className="space-y-4">
      {paso.texto.trim() && <p className="whitespace-pre-line text-sm leading-relaxed text-foreground/85">{paso.texto}</p>}
      {paso.pedido.trim() && (
        <div className="rounded-2xl bg-[#01101E] p-4 text-white">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] font-black uppercase tracking-widest text-white/60">Pedido para tu IA</p>
            <div className="flex flex-wrap gap-1.5">
              <BotonGuardarEnCaja oscuro tipo={/instrucciones|proyecto/i.test(paso.titulo) ? 'instrucciones' : 'pedido'} titulo={paso.titulo} contenido={paso.pedido} />
              <CopiarPedido texto={paso.pedido} />
            </div>
          </div>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-white/90">{paso.pedido}</p>
        </div>
      )}
      {esCotio(paso.pedido) && <ArmarCotio pedido={paso.pedido} />}
      {paso.enlaces.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {principales.map((e) => <BotonIA key={`${e.ia}-${e.url}`} enlace={e} pedido={paso.pedido} />)}
          </div>
          {otros.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              También en {otros.map((e) => <BotonIA key={`${e.ia}-${e.url}`} enlace={e} pedido={paso.pedido} chico />)}
            </p>
          )}
        </div>
      )}
      {paso.control?.trim() && <ControlRespuesta pasoId={paso.id} control={paso.control} />}
      {(paso.guia_url || marcar) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-foreground/10 pt-3">
          {paso.guia_url
            ? <a href={paso.guia_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-bold text-accent hover:underline"><BookOpen className="h-4 w-4" /> Guía paso a paso</a>
            : <span />}
          {marcar && <LoHice {...marcar} />}
        </div>
      )}
    </div>
  );
}

type AlMarcar = (pasoId: string, hecho: boolean) => Promise<void> | void;

/** Lista desplegable de pasos; el que se está haciendo en la clase queda resaltado (y abierto, si se pide). */
export function ListaPasos({ pasos, actual, abrirActual = true, hechos, alMarcar, className }: {
  pasos: Paso[]; actual: string | null; abrirActual?: boolean; hechos?: Set<string>; alMarcar?: AlMarcar; className?: string;
}) {
  return (
    <ol className={cn('space-y-2', className)}>
      {pasos.map((p, i) => {
        const hecho = hechos?.has(p.id) ?? false;
        return (
          <li key={p.id} id={`paso-${p.id}`} className="scroll-mt-24">
            <details open={abrirActual && p.id === actual} className={cn('group rounded-2xl border bg-card transition-colors [&_summary::-webkit-details-marker]:hidden',
              p.id === actual ? 'border-accent ring-2 ring-accent/40' : 'border-foreground/10')}>
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3">
                {hecho
                  ? <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-500" aria-label="Hecho" />
                  : <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-black', p.id === actual ? 'bg-accent text-white' : 'bg-foreground/10')}>{i + 1}</span>}
                <span className={cn('min-w-0 flex-1 font-bold leading-snug', hecho && 'text-muted-foreground')}>{p.titulo}</span>
                {p.id === actual && <span className="insignia bg-emerald-500/15 text-emerald-500">Ahora</span>}
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <div className="px-4 pb-4">
                <CuerpoPaso paso={p} marcar={alMarcar ? { hecho, alMarcar: (h) => alMarcar(p.id, h) } : undefined} />
              </div>
            </details>
          </li>
        );
      })}
    </ol>
  );
}

/** El paso que se está haciendo, grande y arriba de todo. */
export function PasoAhora({ pasos, actual, hechos, alMarcar, className }: {
  pasos: Paso[]; actual: string | null; hechos?: Set<string>; alMarcar?: AlMarcar; className?: string;
}) {
  const i = pasos.findIndex((p) => p.id === actual);
  if (i < 0) return null;
  const p = pasos[i];
  return (
    <section className={cn('rounded-3xl border-2 border-accent bg-card p-5 sm:p-6', className)} aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-accent">
          <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" /></span>
          Ahora en clase · paso {i + 1} de {pasos.length}
        </p>
        <ElegirIA />
      </div>
      <h2 className="mt-2 text-xl font-black leading-snug">{p.titulo}</h2>
      <div className="mt-3">
        <CuerpoPaso paso={p} marcar={alMarcar ? { hecho: hechos?.has(p.id) ?? false, alMarcar: (h) => alMarcar(p.id, h) } : undefined} />
      </div>
    </section>
  );
}

// Paso a paso de un encuentro en vivo: qué hacemos, un botón por IA que abre la pantalla justa,
// el pedido para copiar y la guía del estudio. Lo usan el aula, la página del QR y el modo clase.

import { useState } from 'react';
import { BookOpen, Check, ChevronDown, Copy, ExternalLink } from 'lucide-react';
import { cn } from '@/lib/util';

export type IAEnlace = 'claude' | 'chatgpt' | 'gemini' | 'otro';
export interface EnlacePaso { ia: IAEnlace; texto: string; url: string }
export interface Paso {
  id: string; modulo_id: string; orden: number; titulo: string; texto: string; pedido: string; enlaces: EnlacePaso[]; guia_url: string | null;
}

export const NOMBRE_IA: Record<IAEnlace, string> = { claude: 'Claude', chatgpt: 'ChatGPT', gemini: 'Gemini', otro: 'Otro' };

// Un color por IA para reconocer el botón de un vistazo (sin logos de terceros).
const COLOR_IA: Record<IAEnlace, string> = {
  claude: 'bg-[#c96442] hover:bg-[#b4583a] text-white',
  chatgpt: 'bg-[#10a37f] hover:bg-[#0e8f6f] text-white',
  gemini: 'bg-[#4b7bec] hover:bg-[#3d6bd8] text-white',
  otro: 'bg-foreground/10 hover:bg-foreground/15 text-foreground',
};

function Copiar({ texto }: { texto: string }) {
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

export function CuerpoPaso({ paso }: { paso: Paso }) {
  return (
    <div className="space-y-4">
      {paso.texto.trim() && <p className="whitespace-pre-line text-sm leading-relaxed text-foreground/85">{paso.texto}</p>}
      {paso.enlaces.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {paso.enlaces.map((e) => (
            <a key={`${e.ia}-${e.url}`} href={e.url} target="_blank" rel="noopener noreferrer"
              className={cn('inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black transition-colors', COLOR_IA[e.ia])}>
              {e.texto} <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ))}
        </div>
      )}
      {paso.pedido.trim() && (
        <div className="rounded-2xl bg-[#01101E] p-4 text-white">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] font-black uppercase tracking-widest text-white/60">Pedido para copiar</p>
            <Copiar texto={paso.pedido} />
          </div>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-white/90">{paso.pedido}</p>
        </div>
      )}
      {paso.guia_url && (
        <a href={paso.guia_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-bold text-accent hover:underline">
          <BookOpen className="h-4 w-4" /> Leer la guía paso a paso
        </a>
      )}
    </div>
  );
}

/** Lista desplegable de pasos; el que se está haciendo en la clase queda abierto y resaltado. */
export function ListaPasos({ pasos, actual, abrirActual = true, className }: { pasos: Paso[]; actual: string | null; abrirActual?: boolean; className?: string }) {
  return (
    <ol className={cn('space-y-2', className)}>
      {pasos.map((p, i) => (
        <li key={p.id}>
          <details open={abrirActual && p.id === actual} className={cn('group rounded-2xl border bg-card transition-colors [&_summary::-webkit-details-marker]:hidden',
            p.id === actual ? 'border-accent ring-2 ring-accent/40' : 'border-foreground/10')}>
            <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3">
              <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-black', p.id === actual ? 'bg-accent text-white' : 'bg-foreground/10')}>{i + 1}</span>
              <span className="min-w-0 flex-1 font-bold leading-snug">{p.titulo}</span>
              {p.id === actual && <span className="insignia bg-emerald-400/15 text-emerald-600 dark:text-emerald-300">Ahora</span>}
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <div className="px-4 pb-4"><CuerpoPaso paso={p} /></div>
          </details>
        </li>
      ))}
    </ol>
  );
}

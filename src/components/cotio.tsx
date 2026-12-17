// Armador COTIO: cinco campos (contexto, objeto, tarea, input, output) que arman el pedido mientras se
// escriben, con su vista previa, y un toque que lo copia y abre la IA de cada alumno. Si el pedido del paso
// ya viene escrito con COTIO, arranca con esas partes para que cada uno lo adapte a su caso. Dentro del aula,
// el tutor lo revisa parte por parte («Revisá mi pedido») y se puede guardar en la caja de herramientas.

import { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, GraduationCap, Loader2, RotateCcw, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/util';
import { NOMBRE_IA, useMiIA } from '@/components/pasos';
import { BotonGuardarEnCaja, useCursoActual } from '@/components/caja';
import { api, mensajeDe } from '@/lib/api';

const PARTES = [
  { clave: 'contexto', letra: 'C', nombre: 'Contexto', ayuda: 'Quién sos, dónde trabajás y qué pasó. Los datos del caso, sin nombres reales.' },
  { clave: 'objeto', letra: 'O', nombre: 'Objeto', ayuda: 'Qué se busca en el fondo: lo que quiere el cliente, no la tarea.' },
  { clave: 'tarea', letra: 'T', nombre: 'Tarea', ayuda: 'Qué tiene que hacer la IA, paso por paso, y qué no tiene que hacer.' },
  { clave: 'input', letra: 'I', nombre: 'Input', ayuda: 'Con qué material trabaja: lo que adjuntás o pegás, y que no use otros datos.' },
  { clave: 'output', letra: 'O', nombre: 'Output', ayuda: 'Cómo querés la respuesta: cuadro, lista, extensión, orden.' },
] as const;
type Clave = (typeof PARTES)[number]['clave'];
type Partes = Record<Clave, string>;

const VACIO: Partes = { contexto: '', objeto: '', tarea: '', input: '', output: '' };

/** Lee un pedido escrito como «Contexto: … Objeto: … Tarea: … Input: … Output: …». Null si no lo es. */
export function leerCotio(pedido: string): Partes | null {
  const partes = { ...VACIO };
  const re = /^(contexto|objeto|tarea|input|output)\s*:\s*/gim;
  const marcas = [...pedido.matchAll(re)];
  if (marcas.length < 3) return null;
  marcas.forEach((m, i) => {
    const desde = (m.index ?? 0) + m[0].length;
    const hasta = i + 1 < marcas.length ? marcas[i + 1].index : pedido.length;
    partes[m[1].toLowerCase() as Clave] = pedido.slice(desde, hasta).trim();
  });
  return partes;
}

export const armarCotio = (p: Partes) =>
  PARTES.filter((x) => p[x.clave].trim()).map((x) => `${x.nombre}: ${p[x.clave].trim()}`).join('\n');

const URL_IA = { claude: 'https://claude.ai/new', chatgpt: 'https://chatgpt.com/', gemini: 'https://gemini.google.com/app' } as const;
const COLOR_IA = { claude: 'bg-[#c96442] hover:bg-[#b4583a]', chatgpt: 'bg-[#10a37f] hover:bg-[#0e8f6f]', gemini: 'bg-[#4b7bec] hover:bg-[#3d6bd8]' } as const;

type EstadoParte = 'bien' | 'floja' | 'falta';
interface Revision { partes: Record<Clave, { estado: EstadoParte; comentario: string }>; general: string; restantes: number }
const ESTILO_ESTADO: Record<EstadoParte, [string, string]> = {
  bien: ['Bien', 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'],
  floja: ['Floja', 'bg-amber-400/20 text-amber-700 dark:text-amber-200'],
  falta: ['Falta', 'bg-red-500/15 text-red-600 dark:text-red-300'],
};

/** El tutor del curso mira el pedido y dice, parte por parte, qué está bien, qué está flojo y qué falta. */
function RevisarPedido({ pedido, alRevisar }: { pedido: string; alRevisar: (r: Revision | null) => void }) {
  const slug = useCursoActual();
  const [ocupado, setOcupado] = useState(false);
  if (!slug) return null;
  async function revisar() {
    setOcupado(true);
    try {
      alRevisar(await api<Revision>(`/aprender/${slug}/revisar-pedido`, { body: { pedido } }));
    } catch (e) {
      toast.error(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <button type="button" onClick={() => void revisar()} disabled={ocupado || pedido.length < 20}
      className="inline-flex items-center gap-2 rounded-xl border-2 border-accent/50 px-4 py-2 text-sm font-black text-accent transition-colors hover:bg-accent/10 disabled:opacity-40">
      {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <GraduationCap className="h-4 w-4" />} {ocupado ? 'El tutor está leyendo…' : 'Revisá mi pedido'}
    </button>
  );
}

export function ArmadorCotio({ inicial }: { inicial?: string }) {
  const base = useMemo(() => (inicial && leerCotio(inicial)) || VACIO, [inicial]);
  const [p, setP] = useState<Partes>(base);
  const [enfocada, setEnfocada] = useState<Clave | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [revision, setRevision] = useState<Revision | null>(null);
  const [miIA] = useMiIA();
  const pedido = armarCotio(p);
  const completas = PARTES.filter((x) => p[x.clave].trim().length >= 8).length;
  const ias = miIA === 'todas' ? (['claude', 'chatgpt', 'gemini'] as const) : ([miIA] as const);

  const copiar = async (ia?: keyof typeof URL_IA) => {
    try {
      await navigator.clipboard.writeText(pedido);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2500);
      toast.success(ia ? `Pedido copiado. Pegalo en ${NOMBRE_IA[ia]} con Ctrl+V (Cmd+V en Mac).` : 'Pedido copiado.');
    } catch { /* sin portapapeles: el pedido queda a la vista para copiarlo a mano */ }
  };

  return (
    <div className="overflow-hidden rounded-3xl border border-foreground/10 bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-foreground/10 px-5 py-4">
        <div>
          <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-accent"><Wand2 className="h-4 w-4" /> Armador COTIO</p>
          <p className="mt-1 text-sm text-muted-foreground">Completá las cinco partes y mirá cómo queda el pedido.</p>
        </div>
        <div className="flex items-center gap-1.5" aria-label={`${completas} de 5 partes completas`}>
          {PARTES.map((x) => (
            <span key={x.clave} title={x.nombre}
              className={cn('flex h-8 w-8 items-center justify-center rounded-lg text-sm font-black transition-all duration-300',
                revision ? cn('scale-100', { bien: 'bg-emerald-500 text-white', floja: 'bg-amber-400 text-[#01101E]', falta: 'bg-red-500 text-white' }[revision.partes[x.clave].estado])
                  : p[x.clave].trim().length >= 8 ? 'scale-100 bg-accent text-white' : 'scale-90 bg-foreground/10 text-muted-foreground',
                enfocada === x.clave && 'ring-2 ring-accent ring-offset-2 ring-offset-card')}>
              {x.letra}
            </span>
          ))}
        </div>
      </div>

      <div className="grid gap-0">
        <div className="space-y-3 p-5">
          {PARTES.map((x) => (
            <label key={x.clave} className="block">
              <span className="flex items-baseline gap-2">
                <span className="font-black text-accent">{x.letra}</span>
                <span className="text-sm font-bold">{x.nombre}</span>
              </span>
              <textarea value={p[x.clave]} rows={x.clave === 'tarea' || x.clave === 'contexto' ? 3 : 2}
                onFocus={() => setEnfocada(x.clave)} onBlur={() => setEnfocada(null)}
                onChange={(e) => setP({ ...p, [x.clave]: e.target.value })}
                placeholder={x.ayuda}
                className="campo mt-1 resize-y text-sm leading-relaxed" />
              {revision && revision.partes[x.clave].comentario && (
                <span className="mt-1.5 flex items-start gap-2 text-xs leading-snug">
                  <span className={cn('insignia shrink-0', ESTILO_ESTADO[revision.partes[x.clave].estado][1])}>{ESTILO_ESTADO[revision.partes[x.clave].estado][0]}</span>
                  <span className="text-foreground/80">{revision.partes[x.clave].comentario}</span>
                </span>
              )}
            </label>
          ))}
          {revision?.general && (
            <div className="rounded-2xl border border-accent/30 bg-accent/5 px-4 py-3 text-sm">
              <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-accent"><GraduationCap className="h-3.5 w-3.5" /> El tutor dice</p>
              <p className="mt-1 leading-snug">{revision.general}</p>
              <p className="mt-1.5 text-xs text-muted-foreground">Corregí y volvé a pedir la revisión. Te quedan {revision.restantes} consultas al tutor hoy.</p>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <RevisarPedido pedido={pedido} alRevisar={setRevision} />
            {inicial && (
              <button type="button" className="inline-flex items-center gap-1.5 px-2 text-xs font-bold text-muted-foreground hover:text-foreground" onClick={() => { setP(base); setRevision(null); }}>
                <RotateCcw className="h-3.5 w-3.5" /> Volver al pedido de la clase
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col bg-[#01101E] p-5 text-white">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] font-black uppercase tracking-widest text-white/60">Tu pedido</p>
            <div className="flex flex-wrap gap-1.5">
            <BotonGuardarEnCaja oscuro tipo="pedido" titulo={p.tarea.trim().split('\n')[0]?.slice(0, 80) || 'Pedido COTIO'} contenido={pedido} />
            <button type="button" disabled={!pedido} onClick={() => void copiar()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold transition-colors hover:bg-white/20 disabled:opacity-40">
              {copiado ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copiado ? 'Copiado' : 'Copiar'}
            </button>
            </div>
          </div>
          <div className="mt-3 flex-1 space-y-2.5 text-sm leading-relaxed">
            {pedido ? PARTES.filter((x) => p[x.clave].trim()).map((x) => (
              <p key={x.clave} className={cn('rounded-lg px-2 py-1 transition-colors', enfocada === x.clave && 'bg-white/10')}>
                <span className="font-black text-[#66b0cc]">{x.nombre}:</span> <span className="whitespace-pre-line text-white/90">{p[x.clave].trim()}</span>
              </p>
            )) : <p className="text-white/50">A medida que completes las partes, el pedido se arma acá.</p>}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {ias.map((ia) => (
              <a key={ia} href={URL_IA[ia]} target="_blank" rel="noopener noreferrer" onClick={() => void copiar(ia)}
                aria-disabled={!pedido}
                className={cn('inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black text-white transition-colors', COLOR_IA[ia], !pedido && 'pointer-events-none opacity-40')}>
                Copiar y abrir {NOMBRE_IA[ia]} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ))}
          </div>
          {completas < 5 && pedido && <p className="mt-3 text-xs text-white/50">Faltan {5 - completas} {5 - completas === 1 ? 'parte' : 'partes'}: un pedido completo da respuestas más precisas.</p>}
        </div>
      </div>
    </div>
  );
}

// «Mi caja de herramientas»: lo que cada alumno construye en el curso (pedidos COTIO, instrucciones de proyecto,
// skills, herramientas) queda guardado en su aula para reutilizarlo. En el encuentro de agentes son las piezas que
// el agente usa. Los pasos y el armador COTIO guardan acá con «Guardar en mi caja».

import { createContext, useCallback, useContext, useEffect, useState, type FormEvent } from 'react';
import { BookmarkPlus, Check, ChevronDown, Copy, Download, Loader2, Package, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { cn } from '@/lib/util';

/** El curso que se está cursando (su slug). Sin él, los botones de guardar y revisar no aparecen. */
export const ContextoCurso = createContext<string | null>(null);
export const useCursoActual = () => useContext(ContextoCurso);

export type TipoHerramienta = 'pedido' | 'instrucciones' | 'skill' | 'herramienta' | 'otro';
export interface Herramienta { id: string; tipo: TipoHerramienta; titulo: string; contenido: string; created_at: string; updated_at: string }

const NOMBRE_TIPO: Record<TipoHerramienta, string> = {
  pedido: 'Pedido', instrucciones: 'Instrucciones de proyecto', skill: 'Skill', herramienta: 'Herramienta', otro: 'Otro',
};
const EVENTO = 'mr-caja';

export async function guardarEnCaja(slug: string, h: { tipo: TipoHerramienta; titulo: string; contenido: string }) {
  await api(`/aprender/${slug}/herramientas`, { body: h });
  window.dispatchEvent(new Event(EVENTO));
}

/** Botón chico que guarda un texto en la caja del alumno. */
export function BotonGuardarEnCaja({ tipo, titulo, contenido, oscuro, className }: {
  tipo: TipoHerramienta; titulo: string; contenido: string; oscuro?: boolean; className?: string;
}) {
  const slug = useCursoActual();
  const [estado, setEstado] = useState<'listo' | 'guardando' | 'guardado'>('listo');
  if (!slug) return null;
  async function guardar() {
    if (!contenido.trim() || estado === 'guardando') return;
    setEstado('guardando');
    try {
      await guardarEnCaja(slug!, { tipo, titulo: titulo.slice(0, 140), contenido });
      setEstado('guardado');
      toast.success('Guardado en tu caja de herramientas.');
      window.setTimeout(() => setEstado('listo'), 3000);
    } catch (e) {
      toast.error(mensajeDe(e));
      setEstado('listo');
    }
  }
  return (
    <button type="button" onClick={() => void guardar()} disabled={!contenido.trim() || estado === 'guardando'}
      className={cn('inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-40',
        oscuro ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-foreground/5 text-foreground hover:bg-foreground/10', className)}>
      {estado === 'guardando' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : estado === 'guardado' ? <Check className="h-3.5 w-3.5" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
      {estado === 'guardado' ? 'Guardado' : 'Guardar en mi caja'}
    </button>
  );
}

function Formulario({ inicial, alGuardar, alCancelar }: {
  inicial?: Pick<Herramienta, 'tipo' | 'titulo' | 'contenido'>;
  alGuardar: (h: { tipo: TipoHerramienta; titulo: string; contenido: string }) => Promise<void>;
  alCancelar: () => void;
}) {
  const [tipo, setTipo] = useState<TipoHerramienta>(inicial?.tipo ?? 'pedido');
  const [titulo, setTitulo] = useState(inicial?.titulo ?? '');
  const [contenido, setContenido] = useState(inicial?.contenido ?? '');
  const [ocupado, setOcupado] = useState(false);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    try { await alGuardar({ tipo, titulo, contenido }); } catch (err) { toast.error(mensajeDe(err)); } finally { setOcupado(false); }
  }
  return (
    <form onSubmit={enviar} className="space-y-2.5 rounded-2xl border border-accent/40 bg-accent/5 p-4">
      <div className="grid gap-2.5 sm:grid-cols-[12rem_1fr]">
        <select className="campo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoHerramienta)} aria-label="Tipo">
          {(Object.keys(NOMBRE_TIPO) as TipoHerramienta[]).map((t) => <option key={t} value={t}>{NOMBRE_TIPO[t]}</option>)}
        </select>
        <input className="campo" required placeholder="Nombre. Ej.: Oficio Ley 22.172 para Salta" value={titulo} maxLength={140} onChange={(e) => setTitulo(e.target.value)} />
      </div>
      <textarea className="campo min-h-32 font-mono text-xs leading-relaxed" required placeholder="Pegá el pedido, las instrucciones o la skill" value={contenido} maxLength={20000} onChange={(e) => setContenido(e.target.value)} />
      <div className="flex gap-2">
        <button className="btn-acento flex-1" disabled={ocupado || titulo.trim().length < 2 || !contenido.trim()}>{ocupado && <Loader2 className="h-4 w-4 animate-spin" />} Guardar</button>
        <button type="button" className="btn-secundario" onClick={alCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

function Item({ h, alCambiar, alBorrar }: { h: Herramienta; alCambiar: (h: Herramienta) => void; alBorrar: (id: string) => void }) {
  const [editando, setEditando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  if (editando) {
    return (
      <li>
        <Formulario inicial={h} alCancelar={() => setEditando(false)} alGuardar={async (d) => {
          const r = await api<{ herramienta: Herramienta }>(`/herramientas/${h.id}`, { metodo: 'PATCH', body: d });
          alCambiar(r.herramienta);
          setEditando(false);
        }} />
      </li>
    );
  }
  return (
    <li>
      <details className="group rounded-2xl border border-white/10 bg-card [&_summary::-webkit-details-marker]:hidden">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3">
          <span className="insignia shrink-0 bg-accent/15 text-accent">{NOMBRE_TIPO[h.tipo]}</span>
          <span className="min-w-0 flex-1 truncate font-bold">{h.titulo}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-3 px-4 pb-4">
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-[#01101E] p-3 font-sans text-xs leading-relaxed text-white/90">{h.contenido}</pre>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="inline-flex items-center gap-1.5 rounded-lg bg-foreground/5 px-3 py-1.5 text-xs font-bold hover:bg-foreground/10"
              onClick={() => void navigator.clipboard.writeText(h.contenido).then(() => { setCopiado(true); window.setTimeout(() => setCopiado(false), 2500); }).catch(() => {})}>
              {copiado ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copiado ? 'Copiado' : 'Copiar'}
            </button>
            <button type="button" className="inline-flex items-center gap-1.5 rounded-lg bg-foreground/5 px-3 py-1.5 text-xs font-bold hover:bg-foreground/10" onClick={() => setEditando(true)}>
              <Pencil className="h-3.5 w-3.5" /> Editar
            </button>
            <button type="button" className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-500/10"
              onClick={() => { if (window.confirm(`¿Borrar «${h.titulo}» de tu caja?`)) alBorrar(h.id); }}>
              <Trash2 className="h-3.5 w-3.5" /> Borrar
            </button>
          </div>
        </div>
      </details>
    </li>
  );
}

function descargar(herramientas: Herramienta[], curso: string) {
  const texto = [`# Mi caja de herramientas · ${curso}`, '',
    ...herramientas.flatMap((h) => [`## ${h.titulo}`, `_${NOMBRE_TIPO[h.tipo]}_`, '', h.contenido, ''])].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: 'text/markdown;charset=utf-8' }));
  a.download = 'mi-caja-de-herramientas.md';
  a.click();
  URL.revokeObjectURL(a.href);
}

export function CajaHerramientas({ slug, curso }: { slug: string; curso: string }) {
  const [lista, setLista] = useState<Herramienta[] | null>(null);
  const [agregando, setAgregando] = useState(false);
  const cargar = useCallback(() => api<{ herramientas: Herramienta[] }>(`/aprender/${slug}/herramientas`).then((d) => setLista(d.herramientas)).catch(() => setLista([])), [slug]);
  useEffect(() => {
    void cargar();
    const alGuardar = () => void cargar();
    window.addEventListener(EVENTO, alGuardar);
    return () => window.removeEventListener(EVENTO, alGuardar);
  }, [cargar]);

  async function borrar(id: string) {
    try {
      await api(`/herramientas/${id}`, { metodo: 'DELETE' });
      setLista((l) => (l ?? []).filter((h) => h.id !== id));
    } catch (e) {
      toast.error(mensajeDe(e));
    }
  }

  return (
    <section id="caja" className="cristal animate-fade-in-up scroll-mt-24 rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black"><Package className="h-5 w-5 text-accent" /> Mi caja de herramientas</h2>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Lo que construís en el curso queda acá: tus pedidos, las instrucciones de tu proyecto y tus skills. En el encuentro de agentes son las piezas que va a usar tu agente.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!!lista?.length && <button type="button" className="btn-secundario" onClick={() => descargar(lista, curso)}><Download className="h-4 w-4" /> Descargar todo</button>}
          {!agregando && <button type="button" className="btn-acento" onClick={() => setAgregando(true)}><Plus className="h-4 w-4" /> Agregar</button>}
        </div>
      </div>
      {agregando && (
        <div className="mt-4">
          <Formulario alCancelar={() => setAgregando(false)} alGuardar={async (d) => {
            const r = await api<{ herramienta: Herramienta }>(`/aprender/${slug}/herramientas`, { body: d });
            setLista((l) => [r.herramienta, ...(l ?? [])]);
            setAgregando(false);
            toast.success('Guardado en tu caja de herramientas.');
          }} />
        </div>
      )}
      {lista && lista.length === 0 && !agregando && (
        <p className="mt-4 rounded-2xl border border-dashed border-white/15 px-4 py-4 text-sm text-muted-foreground">
          Todavía está vacía. En cada paso y en el armador COTIO vas a ver «Guardar en mi caja»: lo que guardes aparece acá, listo para copiar o descargar.
        </p>
      )}
      {!!lista?.length && (
        <ul className="mt-4 space-y-2">
          {lista.map((h) => <Item key={h.id} h={h} alBorrar={(id) => void borrar(id)} alCambiar={(n) => setLista((l) => (l ?? []).map((x) => (x.id === n.id ? n : x)))} />)}
        </ul>
      )}
    </section>
  );
}

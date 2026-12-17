// Modo clase de un encuentro en vivo: QR para dar el presente, consignas para responder desde el celular
// y las respuestas llegando en el momento. Se deja abierto durante el Zoom.

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router-dom';
import { Volume2, FileText, Flashlight, Highlighter, Eraser, BarChart3, Sparkles, ArrowDown, ArrowLeft, ArrowUp, CheckCircle2, ChevronLeft, ChevronRight, Eye, EyeOff, Expand, ListChecks, Loader2, Lock, LockOpen, Pencil, Plus, Presentation, Radio, Trash2, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { Aviso, Cargando } from '@/components/ui';
import { cn } from '@/lib/util';
import { horario } from '@/components/vivo';
import { Nube } from '@/components/nube';
import { CuerpoPaso, NOMBRE_IA, type EnlacePaso, type IAEnlace, type Paso } from '@/components/pasos';

interface Alumno { id: string; nombre: string; apellido: string; origen: 'qr' | 'manual' | null; presente_desde: string | null }
interface Respuesta { nombre: string; texto: string; opcion: number | null }
interface Consigna { id: string; tipo: 'texto' | 'opcion'; enunciado: string; opciones: string[]; abierta: boolean; created_at: string; respuestas: Respuesta[] }
interface Datos {
  encuentro: { id: string; titulo: string; inicio: string | null; fin: string | null; codigo_vivo: string | null; vivo_abierto: boolean; paso_actual: string | null; curso_id: string; curso_titulo: string; slug: string };
  alumnos: Alumno[];
  consignas: Consigna[];
  pasos: Paso[];
  recursos: Recurso[];
}
interface Recurso { id: string; nombre: string; mime: string }

const IAS_FIJAS: Exclude<IAEnlace, 'otro'>[] = ['claude', 'chatgpt', 'gemini'];

/** Alta o edición de un paso: título, qué hacer, un enlace por IA (vacío = sin botón), pedido y guía. */
function EditorPaso({ moduloId, paso, alTerminar }: { moduloId: string; paso: Paso | null; alTerminar: () => void }) {
  const urlDe = (ia: IAEnlace) => paso?.enlaces.find((e) => e.ia === ia)?.url ?? '';
  const [titulo, setTitulo] = useState(paso?.titulo ?? '');
  const [texto, setTexto] = useState(paso?.texto ?? '');
  const [pedido, setPedido] = useState(paso?.pedido ?? '');
  const [guia, setGuia] = useState(paso?.guia_url ?? '');
  const [control, setControl] = useState(paso?.control ?? '');
  const [urls, setUrls] = useState<Record<string, string>>(Object.fromEntries(IAS_FIJAS.map((ia) => [ia, urlDe(ia)])));
  const [ocupado, setOcupado] = useState(false);

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    const enlaces: EnlacePaso[] = [
      ...IAS_FIJAS.filter((ia) => urls[ia].trim()).map((ia) => ({ ia, texto: `Abrir en ${NOMBRE_IA[ia]}`, url: urls[ia].trim() })),
      ...(paso?.enlaces.filter((e) => e.ia === 'otro') ?? []),
    ];
    setOcupado(true);
    try {
      const body = { titulo, texto, pedido, enlaces, guia_url: guia.trim(), control };
      if (paso) await api(`/admin/pasos/${paso.id}`, { metodo: 'PATCH', body });
      else await api(`/admin/modulos/${moduloId}/pasos`, { body });
      toast.success(paso ? 'Paso guardado.' : 'Paso agregado.');
      alTerminar();
    } catch (err) {
      toast.error(mensajeDe(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={guardar} className="space-y-3 rounded-2xl border border-accent/40 bg-accent/5 p-4">
      <input className="campo" required placeholder="Título del paso. Ej.: Crear el proyecto del estudio" value={titulo} maxLength={140} onChange={(e) => setTitulo(e.target.value)} />
      <textarea className="campo min-h-20" placeholder="Qué hacer y para qué, en pocas líneas" value={texto} maxLength={2000} onChange={(e) => setTexto(e.target.value)} />
      <div className="grid gap-2 sm:grid-cols-3">
        {IAS_FIJAS.map((ia) => (
          <input key={ia} className="campo" placeholder={`Enlace en ${NOMBRE_IA[ia]} (https://…)`} value={urls[ia]} maxLength={500} onChange={(e) => setUrls({ ...urls, [ia]: e.target.value })} />
        ))}
      </div>
      <textarea className="campo min-h-20 font-mono text-xs" placeholder="Pedido para copiar (opcional)" value={pedido} maxLength={4000} onChange={(e) => setPedido(e.target.value)} />
      <textarea className="campo min-h-20 text-sm" placeholder="Controlá tu respuesta: un control por línea, para que el alumno revise lo que le dio la IA (opcional)" value={control} maxLength={3000} onChange={(e) => setControl(e.target.value)} />
      <input className="campo" placeholder="Guía del estudio (https://www.marcorossi.com.ar/guias/…)" value={guia} maxLength={500} onChange={(e) => setGuia(e.target.value)} />
      <div className="flex gap-2">
        <button className="btn-primario flex-1" disabled={ocupado || titulo.trim().length < 3}>{ocupado && <Loader2 className="h-4 w-4 animate-spin" />} {paso ? 'Guardar' : 'Agregar paso'}</button>
        <button type="button" className="btn-secundario" onClick={alTerminar}>Cancelar</button>
      </div>
    </form>
  );
}

/** Los pasos del encuentro: se preparan antes y, en la clase, «Mostrar» lo resalta en el aula y en el celular de todos. */
/** Avance de un paso: cuántos marcaron «Lo hice», contra los presentes. */
function Avance({ hechos, presentes, className }: { hechos: number; presentes: number; className?: string }) {
  const pct = presentes ? Math.min(100, Math.round((hechos / presentes) * 100)) : 0;
  return (
    <div className={className}>
      <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> {hechos} {hechos === 1 ? 'lo hizo' : 'lo hicieron'}</span>
        {presentes > 0 && <span>de {presentes} presentes</span>}
      </p>
      {presentes > 0 && <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${pct}%` }} /></div>}
    </div>
  );
}

/** Los pasos del encuentro: se preparan antes y, en la clase, «Mostrar» lo resalta en el aula y en el celular de todos. */
function PanelPasos({ moduloId, pasos, actual, presentes, proyectando, mostrar, alProyectar, alCambiar }: {
  moduloId: string; pasos: Paso[]; actual: string | null; presentes: number; proyectando: boolean;
  mostrar: (pasoId: string | null) => Promise<void>; alProyectar: () => void; alCambiar: () => void;
}) {
  const [editando, setEditando] = useState<string | 'nuevo' | null>(null);
  async function accion(fn: () => Promise<unknown>) {
    try { await fn(); alCambiar(); } catch (err) { toast.error(mensajeDe(err)); }
  }
  const i = pasos.findIndex((p) => p.id === actual);
  const ir = (delta: 1 | -1) => {
    const j = i < 0 ? (delta > 0 ? 0 : -1) : i + delta;
    if (j >= 0 && j < pasos.length) void mostrar(pasos[j].id);
  };

  // Flechas del teclado (y Av Pág / Re Pág del control de presentaciones mientras se proyecta).
  useEffect(() => {
    const alTeclear = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      if (editando || ev.metaKey || ev.ctrlKey || ev.altKey || (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)))) return;
      const siguiente = ev.key === 'ArrowRight' || (proyectando && ev.key === 'PageDown');
      const anterior = ev.key === 'ArrowLeft' || (proyectando && ev.key === 'PageUp');
      if (siguiente || anterior) { ev.preventDefault(); ir(siguiente ? 1 : -1); }
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  });

  return (
    <div className="tarjeta space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-black"><ListChecks className="h-4 w-4 text-accent" /> Paso a paso</h2>
        {pasos.length > 0 && (
          <div className="flex gap-2">
            <button className="btn-fantasma btn-chico" disabled={i <= 0} onClick={() => ir(-1)} aria-label="Paso anterior"><ChevronLeft className="h-4 w-4" /></button>
            <button className="btn-acento btn-chico" disabled={i >= pasos.length - 1} onClick={() => ir(1)}>{i < 0 ? 'Empezar' : 'Siguiente'} <ChevronRight className="h-4 w-4" /></button>
            <button className="btn-secundario btn-chico" onClick={alProyectar}><Presentation className="h-3.5 w-3.5" /> Proyectar</button>
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">Lo ven en el aula y en el celular; el que muestres se les resalta arriba de todo mientras la asistencia esté abierta. Con las flechas ← → del teclado pasás de un paso a otro.</p>
      <ol className="space-y-2">
        {pasos.map((p, n) => (
          <li key={p.id}>
            {editando === p.id ? <EditorPaso moduloId={moduloId} paso={p} alTerminar={() => { setEditando(null); alCambiar(); }} /> : (
              <div className={cn('rounded-2xl border p-3', p.id === actual ? 'border-accent ring-2 ring-accent/40' : 'border-foreground/10')}>
                <div className="flex items-start gap-2">
                  <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-black', p.id === actual ? 'bg-accent text-white' : 'bg-muted')}>{n + 1}</span>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <p className="font-bold leading-snug">{p.titulo}</p>
                    {(p.id === actual || (p.hechos ?? 0) > 0) && <Avance hechos={p.hechos ?? 0} presentes={presentes} className="mt-1.5" />}
                  </div>
                  {p.id === actual
                    ? <button className="btn-fantasma btn-chico" onClick={() => void mostrar(null)}><EyeOff className="h-3.5 w-3.5" /> Mostrando</button>
                    : <button className="btn-secundario btn-chico" onClick={() => void mostrar(p.id)}><Eye className="h-3.5 w-3.5" /> Mostrar</button>}
                </div>
                <div className="mt-2 flex flex-wrap gap-1 pl-9">
                  <button className="btn-fantasma btn-chico" aria-label="Subir" disabled={n === 0} onClick={() => void accion(() => api(`/admin/pasos/${p.id}/mover`, { body: { hacia: 'arriba' } }))}><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button className="btn-fantasma btn-chico" aria-label="Bajar" disabled={n === pasos.length - 1} onClick={() => void accion(() => api(`/admin/pasos/${p.id}/mover`, { body: { hacia: 'abajo' } }))}><ArrowDown className="h-3.5 w-3.5" /></button>
                  <button className="btn-fantasma btn-chico" onClick={() => setEditando(p.id)}><Pencil className="h-3.5 w-3.5" /> Editar</button>
                  <button className="btn-fantasma btn-chico" aria-label="Borrar paso" onClick={() => { if (window.confirm(`¿Borrar el paso «${p.titulo}»?`)) void accion(() => api(`/admin/pasos/${p.id}`, { metodo: 'DELETE' })); }}><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
                {p.id === actual && <div className="mt-3 pl-9"><CuerpoPaso paso={p} /></div>}
              </div>
            )}
          </li>
        ))}
      </ol>
      {editando === 'nuevo'
        ? <EditorPaso moduloId={moduloId} paso={null} alTerminar={() => { setEditando(null); alCambiar(); }} />
        : <button className="btn-secundario w-full" onClick={() => setEditando('nuevo')}><Plus className="h-4 w-4" /> Agregar paso</button>}
    </div>
  );
}

/** El paso a pantalla completa, para compartir en Zoom: título grande, qué hacer, el pedido y cómo entrar. */
function Proyeccion({ pasos, actual, presentes, codigo, enlace, qr, recursos, consignas, alMover, alCerrar }: {
  pasos: Paso[]; actual: string | null; presentes: number; codigo: string | null; enlace: string; qr: string;
  recursos: Recurso[]; consignas: Consigna[];
  alMover: (delta: 1 | -1) => void; alCerrar: () => void;
}) {
  const i = pasos.findIndex((p) => p.id === actual);
  const p = i >= 0 ? pasos[i] : null;
  // La «M»: panel de recursos (audios, PDF, respuestas en vivo) y herramientas para resaltar (foco y resaltador).
  const [panel, setPanel] = useState(false);
  const [herramienta, setHerramienta] = useState<'foco' | 'resaltador' | null>(null);
  const [respuestas, setRespuestas] = useState(false);
  const [elegida, setElegida] = useState<string | null>(null);
  const [borrar, setBorrar] = useState(0);
  const estado = useRef({ panel, herramienta, respuestas });
  estado.current = { panel, herramienta, respuestas };
  useEffect(() => {
    const alTeclear = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      if (ev.metaKey || ev.ctrlKey || ev.altKey || (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)))) return;
      const tecla = ev.key.toLowerCase();
      const { panel: abierto, herramienta: activa, respuestas: viendo } = estado.current;
      if (tecla === 'escape') {
        // Esc deshace de a una cosa: herramienta, respuestas, panel y recién después cierra la proyección.
        if (activa) setHerramienta(null);
        else if (viendo) setRespuestas(false);
        else if (abierto) setPanel(false);
        else alCerrar();
      } else if (tecla === 'm') setPanel((v) => !v);
      else if (tecla === 'f') setHerramienta((h) => (h === 'foco' ? null : 'foco'));
      else if (tecla === 'r') setHerramienta((h) => (h === 'resaltador' ? null : 'resaltador'));
      else if (tecla === 'c') setBorrar((n) => n + 1);
      else if (tecla === 'v') setRespuestas((v) => !v);
      else return;
      ev.preventDefault();
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [alCerrar]);
  const consigna = consignas.find((c) => c.id === elegida) ?? consignas.find((c) => c.abierta) ?? consignas[0] ?? null;

  // En un portal: dentro de la página quedaría debajo del menú flotante.
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex flex-col bg-white text-[#01101E]">
      <div className="relative z-0 flex items-center justify-between gap-4 border-b border-black/10 px-6 py-4 md:px-10">
        <p className="text-sm font-black uppercase tracking-widest text-[#4c93b5]">{p ? `Paso ${i + 1} de ${pasos.length}` : 'Paso a paso'}</p>
        <div className="flex items-center gap-2">
          {p && <span className="mr-2 flex items-center gap-1.5 text-sm font-bold text-black/50"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> {p.hechos ?? 0}{presentes ? ` de ${presentes}` : ''} {(p.hechos ?? 0) === 1 ? 'lo hizo' : 'lo hicieron'}</span>}
          <button className="rounded-lg p-2 hover:bg-black/5 disabled:opacity-30" disabled={i <= 0} onClick={() => alMover(-1)} aria-label="Paso anterior"><ChevronLeft className="h-6 w-6" /></button>
          <button className="rounded-lg p-2 hover:bg-black/5 disabled:opacity-30" disabled={i >= pasos.length - 1} onClick={() => alMover(1)} aria-label="Paso siguiente"><ChevronRight className="h-6 w-6" /></button>
          <button className="rounded-lg p-2 hover:bg-black/5" onClick={alCerrar} aria-label="Cerrar"><X className="h-6 w-6" /></button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-6 py-10 md:px-16">
        {p ? (
          <div className="mx-auto max-w-5xl">
            <h2 className="text-4xl font-black leading-tight md:text-6xl">{p.titulo}</h2>
            {p.texto.trim() && <p className="mt-6 whitespace-pre-line text-xl leading-relaxed text-black/70 md:text-2xl">{p.texto}</p>}
            {p.pedido.trim() && (
              <div className="mt-8 rounded-3xl bg-[#01101E] p-6 text-white md:p-8">
                <p className="text-xs font-black uppercase tracking-widest text-white/60">Pedido para tu IA · copialo desde el aula</p>
                <p className="mt-3 whitespace-pre-line text-lg leading-relaxed md:text-2xl">{p.pedido}</p>
              </div>
            )}
            {p.enlaces.length > 0 && <p className="mt-8 text-lg font-bold text-black/60">Con el botón del aula se abre en {p.enlaces.map((x) => NOMBRE_IA[x.ia]).join(', ').replace(/, ([^,]*)$/, ' o $1')}.</p>}
          </div>
        ) : (
          <p className="mx-auto mt-20 max-w-xl text-center text-2xl font-bold text-black/50">Tocá la flecha → (o la del teclado) para mostrar el primer paso.</p>
        )}
      </div>
      <div className="flex items-center gap-4 border-t border-black/10 px-6 py-3 md:px-10">
        {codigo && <img src={qr} alt="" className="h-16 w-16" />}
        <p className="text-sm font-semibold">
          {codigo ? <>Seguilo en el aula del curso o entrá a <span className="font-black">{enlace}</span> · código <span className="font-mono font-black tracking-widest">{codigo}</span></> : 'Seguilo en el aula del curso.'}
        </p>
        <p className="ml-auto hidden text-xs text-black/40 md:block">← → paso · M recursos · F foco · R resaltar · Esc salir</p>
      </div>
      {respuestas && consigna && <RespuestasGrandes key={consigna.id} c={consigna} consignas={consignas} alCerrar={() => setRespuestas(false)} />}
      {herramienta === 'resaltador' && <Resaltador borrar={borrar} />}
      {herramienta === 'foco' && <Foco />}
      {panel && (
        <PanelM recursos={recursos} consignas={consignas} consigna={consigna} herramienta={herramienta} respuestas={respuestas}
          alHerramienta={(h) => setHerramienta((actual) => (actual === h ? null : h))}
          alRespuestas={(id) => { if (id === consigna?.id && respuestas) setRespuestas(false); else { setElegida(id); setRespuestas(true); } }} alBorrar={() => setBorrar((n) => n + 1)} alCerrar={() => setPanel(false)} />
      )}
    </div>,
    document.body,
  );
}

const urlArchivo = (r: Recurso, ver = false) => `/api/archivos/${r.id}${ver ? '?ver=1' : ''}`;
const sinExtension = (nombre: string) => nombre.replace(/\.[a-z0-9]{2,4}$/i, '');

/** Panel de la «M»: lo que se puede mostrar en la proyección sin salir de ella. */
function PanelM({ recursos, consignas, consigna, herramienta, respuestas, alHerramienta, alRespuestas, alBorrar, alCerrar }: {
  recursos: Recurso[]; consignas: Consigna[]; consigna: Consigna | null; herramienta: 'foco' | 'resaltador' | null; respuestas: boolean;
  alHerramienta: (h: 'foco' | 'resaltador') => void; alRespuestas: (id: string) => void; alBorrar: () => void; alCerrar: () => void;
}) {
  const audios = recursos.filter((r) => r.mime.startsWith('audio/'));
  const otros = recursos.filter((r) => !r.mime.startsWith('audio/'));
  const boton = (activo: boolean) => cn('flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold transition',
    activo ? 'bg-[#66b0cc] text-[#01101E]' : 'bg-white/10 text-white hover:bg-white/20');
  return (
    <aside className="absolute bottom-24 right-6 top-20 z-30 flex w-[24rem] flex-col overflow-hidden rounded-3xl bg-[#01101E]/95 text-white shadow-2xl backdrop-blur animate-fade-in">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <p className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-[#66b0cc]"><Sparkles className="h-4 w-4" /> Recursos</p>
        <button className="rounded-lg p-1.5 hover:bg-white/10" onClick={alCerrar} aria-label="Cerrar recursos"><X className="h-5 w-5" /></button>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <div className="grid grid-cols-2 gap-2">
          <button className={boton(herramienta === 'foco')} onClick={() => alHerramienta('foco')}><Flashlight className="h-4 w-4" /> Foco <kbd className="ml-auto text-xs opacity-60">F</kbd></button>
          <button className={boton(herramienta === 'resaltador')} onClick={() => alHerramienta('resaltador')}><Highlighter className="h-4 w-4" /> Resaltar <kbd className="ml-auto text-xs opacity-60">R</kbd></button>
          {herramienta === 'resaltador' && <button className={cn(boton(false), 'col-span-2')} onClick={alBorrar}><Eraser className="h-4 w-4" /> Borrar lo resaltado <kbd className="ml-auto text-xs opacity-60">C</kbd></button>}
        </div>
        {consignas.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-black uppercase tracking-widest text-white/50">Respuestas · V</p>
            {[...consignas].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((c) => (
              <button key={c.id} className={cn(boton(respuestas && consigna?.id === c.id), 'w-full text-left')} onClick={() => alRespuestas(c.id)}>
                <BarChart3 className="h-4 w-4 shrink-0" /> <span className="min-w-0 flex-1 truncate">{c.enunciado}</span>
                <span className="shrink-0 text-xs opacity-70">{c.abierta ? '● ' : ''}{c.respuestas.length}</span>
              </button>
            ))}
          </div>
        )}
        {audios.length > 0 && (
          <div className="space-y-3">
            <p className="text-xs font-black uppercase tracking-widest text-white/50">Audios</p>
            {audios.map((r) => (
              <div key={r.id} className="rounded-2xl bg-white/5 p-3">
                <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Volume2 className="h-4 w-4 shrink-0 text-[#66b0cc]" /> {sinExtension(r.nombre)}</p>
                <audio controls preload="none" src={urlArchivo(r)} className="h-9 w-full" />
              </div>
            ))}
          </div>
        )}
        {otros.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-black uppercase tracking-widest text-white/50">Documentos</p>
            {otros.map((r) => (
              <a key={r.id} href={urlArchivo(r, true)} target="_blank" rel="noreferrer" className={cn(boton(false), 'w-full')}>
                <FileText className="h-4 w-4 shrink-0 text-[#66b0cc]" /> <span className="truncate">{sinExtension(r.nombre)}</span>
              </a>
            ))}
          </div>
        )}
        {recursos.length === 0 && !consigna && <p className="text-sm text-white/60">Este encuentro todavía no tiene recursos. Se cargan como material de sus clases.</p>}
      </div>
      <p className="border-t border-white/10 px-5 py-3 text-xs text-white/40">M abre y cierra · Esc deshace</p>
    </aside>
  );
}

/** Foco: oscurece la pantalla salvo un círculo que sigue al mouse. */
function Foco() {
  const [pos, setPos] = useState({ x: -999, y: -999 });
  useEffect(() => {
    const mover = (ev: PointerEvent) => setPos({ x: ev.clientX, y: ev.clientY });
    window.addEventListener('pointermove', mover);
    return () => window.removeEventListener('pointermove', mover);
  }, []);
  return (
    <div className="pointer-events-none absolute inset-0 z-20 transition-[background] duration-75"
      style={{ background: `radial-gradient(circle 170px at ${pos.x}px ${pos.y}px, transparent 0, transparent 150px, rgba(1,16,30,.82) 172px)` }} />
  );
}

/** Resaltador: se marca con el mouse en celeste translúcido, como un resaltador sobre papel. C borra. */
function Resaltador({ borrar }: { borrar: number }) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const trazando = useRef(false);
  useEffect(() => {
    const c = lienzo.current;
    if (!c) return;
    const ajustar = () => { c.width = window.innerWidth * devicePixelRatio; c.height = window.innerHeight * devicePixelRatio; };
    ajustar();
    window.addEventListener('resize', ajustar);
    return () => window.removeEventListener('resize', ajustar);
  }, []);
  useEffect(() => {
    const c = lienzo.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
  }, [borrar]);
  const punto = (ev: React.PointerEvent) => [ev.clientX * devicePixelRatio, ev.clientY * devicePixelRatio] as const;
  return (
    <canvas ref={lienzo} className="absolute inset-0 z-20 h-full w-full cursor-crosshair touch-none mix-blend-multiply"
      onPointerDown={(ev) => {
        const ctx = lienzo.current?.getContext('2d');
        if (!ctx) return;
        trazando.current = true;
        (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
        ctx.strokeStyle = 'rgba(102,176,204,0.45)';
        ctx.lineWidth = 26 * devicePixelRatio;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(...punto(ev));
      }}
      onPointerMove={(ev) => {
        if (!trazando.current) return;
        const ctx = lienzo.current?.getContext('2d');
        if (!ctx) return;
        ctx.lineTo(...punto(ev));
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(...punto(ev));
      }}
      onPointerUp={() => { trazando.current = false; }} />
  );
}

/** Votación anterior con las mismas opciones: la de «antes» cuando se repite una votación después del análisis. */
function votacionAnterior(c: Consigna, consignas: Consigna[]) {
  if (c.tipo !== 'opcion') return null;
  const clave = JSON.stringify(c.opciones);
  return consignas
    .filter((o) => o.id !== c.id && o.tipo === 'opcion' && JSON.stringify(o.opciones) === clave && o.created_at < c.created_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
}

const porcentajes = (c: Consigna) => {
  const total = c.respuestas.length;
  return c.opciones.map((_, i) => (total ? Math.round((c.respuestas.filter((r) => r.opcion === i).length / total) * 100) : 0));
};

/** Las respuestas de la consigna, en grande, encima del paso: nube, tarjetas, barras o antes y después. */
function RespuestasGrandes({ c, consignas, alCerrar }: { c: Consigna; consignas: Consigna[]; alCerrar: () => void }) {
  const total = c.respuestas.length;
  const textos = c.respuestas.map((r) => r.texto).filter((t) => t.trim());
  const cortas = textos.length > 0 && textos.filter((t) => t.trim().split(/\s+/).length <= 4).length >= textos.length * 0.6;
  const [vista, setVista] = useState<'nube' | 'tarjetas'>(cortas ? 'nube' : 'tarjetas');
  const antes = votacionAnterior(c, consignas);
  const pAntes = antes ? porcentajes(antes) : null;
  const pAhora = porcentajes(c);
  useEffect(() => {
    if (c.tipo !== 'texto') return;
    const alTeclear = (ev: KeyboardEvent) => { if (ev.key.toLowerCase() === 'n') setVista((v) => (v === 'nube' ? 'tarjetas' : 'nube')); };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [c.tipo]);
  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-white px-6 py-10 md:px-16 animate-fade-in">
      <div className="mx-auto w-full max-w-6xl flex-1 overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-[#4c93b5]">
            {c.abierta && <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#66b0cc] opacity-75" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#4c93b5]" /></span>}
            {c.abierta ? 'En vivo' : 'Consigna cerrada'} · {total} {total === 1 ? 'respuesta' : 'respuestas'}
          </p>
          {c.tipo === 'texto' && total > 0 && (
            <div className="flex rounded-xl bg-[#f5f8fa] p-1 text-sm font-bold">
              {(['nube', 'tarjetas'] as const).map((v) => (
                <button key={v} onClick={() => setVista(v)} className={cn('rounded-lg px-3 py-1.5 transition', vista === v ? 'bg-[#01101E] text-white' : 'text-black/50 hover:text-black')}>
                  {v === 'nube' ? 'Nube' : 'Respuestas'}
                </button>
              ))}
            </div>
          )}
        </div>
        <h2 className="mt-3 text-3xl font-black leading-tight md:text-5xl">{c.enunciado}</h2>
        {c.tipo === 'opcion' ? (
          <div className="mt-10 space-y-7">
            {antes && pAntes && (
              <div className="flex flex-wrap items-center gap-5 text-sm font-bold text-black/60">
                <span className="flex items-center gap-2"><span className="h-3 w-8 rounded-full bg-[#c9d9e4]" /> Antes · {antes.respuestas.length} votos</span>
                <span className="flex items-center gap-2"><span className="h-3 w-8 rounded-full bg-[#01101E]" /> Después · {total} votos</span>
              </div>
            )}
            {c.opciones.map((o, i) => {
              const delta = pAntes ? pAhora[i] - pAntes[i] : 0;
              return (
                <div key={i}>
                  <div className="flex items-baseline justify-between gap-4 text-xl font-bold md:text-2xl">
                    <span>{String.fromCharCode(65 + i)}. {o}</span>
                    <span className="flex items-baseline gap-3">
                      {pAntes && delta !== 0 && <span className={cn('text-base font-black', delta > 0 ? 'text-[#4c93b5]' : 'text-black/40')}>{delta > 0 ? '▲' : '▼'} {Math.abs(delta)} pts</span>}
                      <span className="text-black/50">{pAhora[i]}%</span>
                    </span>
                  </div>
                  {pAntes && <div className="mt-2 h-3 overflow-hidden rounded-full bg-[#f5f8fa]"><div className="h-full rounded-full bg-[#c9d9e4] transition-all duration-700" style={{ width: `${pAntes[i]}%` }} /></div>}
                  <div className={cn('overflow-hidden rounded-full bg-[#c9d9e4]/40', pAntes ? 'mt-1.5 h-5' : 'mt-2 h-5')}><div className="h-full rounded-full bg-[#01101E] transition-all duration-700" style={{ width: `${pAhora[i]}%` }} /></div>
                </div>
              );
            })}
          </div>
        ) : vista === 'nube' ? (
          <div className="mt-6"><Nube respuestas={textos} /></div>
        ) : (
          <div className="mt-10 columns-1 gap-4 md:columns-2 xl:columns-3">
            {c.respuestas.map((r, i) => (
              <div key={i} className="mb-4 break-inside-avoid rounded-2xl bg-[#f5f8fa] p-5 animate-fade-in-up">
                <p className="text-lg leading-snug md:text-xl">{r.texto}</p>
                <p className="mt-2 text-sm font-bold text-[#567f91]">{r.nombre}</p>
              </div>
            ))}
            {total === 0 && <p className="text-xl text-black/50">Todavía no respondió nadie.</p>}
          </div>
        )}
      </div>
      <p className="mx-auto mt-4 w-full max-w-6xl text-xs text-black/40">{c.tipo === 'texto' ? 'N cambia entre nube y respuestas · ' : ''}V o Esc vuelve al paso</p>
      <button className="absolute right-6 top-6 rounded-lg p-2 hover:bg-black/5" onClick={alCerrar} aria-label="Volver al paso"><X className="h-6 w-6" /></button>
    </div>
  );
}

const RAPIDAS = [
  '¿Qué te llevás de este bloque para aplicar en tu trabajo?',
  'Probá el prompt en tu IA y pegá acá lo que te devolvió.',
  '¿Qué duda te quedó hasta acá?',
];

function NuevaConsigna({ moduloId, alCrear }: { moduloId: string; alCrear: () => void }) {
  const [tipo, setTipo] = useState<'texto' | 'opcion'>('texto');
  const [enunciado, setEnunciado] = useState('');
  const [opciones, setOpciones] = useState(['', '']);
  const [ocupado, setOcupado] = useState(false);

  async function lanzar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    try {
      await api(`/admin/modulos/${moduloId}/consignas`, { body: { tipo, enunciado, opciones: tipo === 'opcion' ? opciones : [] } });
      setEnunciado('');
      setOpciones(['', '']);
      toast.success('Consigna abierta: ya la ven en el celular.');
      alCrear();
    } catch (err) {
      toast.error(mensajeDe(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={lanzar} className="tarjeta space-y-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-black">Nueva consigna</h2>
        <div className="flex rounded-xl bg-muted p-1 text-sm font-bold">
          {(['texto', 'opcion'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTipo(t)} className={cn('rounded-lg px-3 py-1.5 transition-colors', tipo === t ? 'bg-card shadow-soft' : 'text-muted-foreground')}>
              {t === 'texto' ? 'Pregunta abierta' : 'Votación'}
            </button>
          ))}
        </div>
      </div>
      <textarea className="campo min-h-20" required placeholder="Ej.: ¿Qué tarea del estudio le darías primero a la IA?" value={enunciado} maxLength={600} onChange={(e) => setEnunciado(e.target.value)} />
      {tipo === 'texto' && (
        <div className="flex flex-wrap gap-2">
          {RAPIDAS.map((r) => <button key={r} type="button" onClick={() => setEnunciado(r)} className="rounded-full border px-3 py-1 text-xs font-semibold text-muted-foreground hover:border-accent hover:text-accent">{r}</button>)}
        </div>
      )}
      {tipo === 'opcion' && (
        <div className="space-y-2">
          {opciones.map((o, i) => (
            <div key={i} className="flex gap-2">
              <input className="campo" required placeholder={`Opción ${String.fromCharCode(65 + i)}`} value={o} maxLength={200} onChange={(e) => setOpciones(opciones.map((x, j) => (j === i ? e.target.value : x)))} />
              {opciones.length > 2 && <button type="button" className="btn-fantasma btn-chico" aria-label="Quitar opción" onClick={() => setOpciones(opciones.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></button>}
            </div>
          ))}
          {opciones.length < 6 && <button type="button" className="text-sm font-semibold text-accent" onClick={() => setOpciones([...opciones, ''])}>+ Agregar opción</button>}
        </div>
      )}
      <button className="btn-primario w-full" disabled={ocupado || enunciado.trim().length < 3}>{ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />} Abrir consigna</button>
      <p className="text-xs text-muted-foreground">Se abre una por vez: al abrir otra, la anterior se cierra. Las respuestas quedan guardadas.</p>
    </form>
  );
}

function TarjetaConsigna({ c, alCambiar }: { c: Consigna; alCambiar: () => void }) {
  async function accion(fn: () => Promise<unknown>) {
    try { await fn(); alCambiar(); } catch (e) { toast.error(mensajeDe(e)); }
  }
  const total = c.respuestas.length;
  return (
    <div className={cn('tarjeta p-5', c.abierta && 'ring-2 ring-accent')}>
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">
            {c.abierta ? <span className="text-accent">Abierta</span> : 'Cerrada'} · {c.tipo === 'opcion' ? 'Votación' : 'Pregunta abierta'} · {total} {total === 1 ? 'respuesta' : 'respuestas'}
          </p>
          <p className="mt-1 font-black leading-snug">{c.enunciado}</p>
        </div>
        <button className="btn-fantasma btn-chico" onClick={() => void accion(() => api(`/admin/consignas/${c.id}`, { metodo: 'PATCH', body: { abierta: !c.abierta } }))}>
          {c.abierta ? <><Lock className="h-3.5 w-3.5" /> Cerrar</> : <><LockOpen className="h-3.5 w-3.5" /> Reabrir</>}
        </button>
        <button className="btn-fantasma btn-chico" aria-label="Borrar consigna" onClick={() => { if (window.confirm('¿Borrar la consigna y sus respuestas? Se borran también de «Mis aportes» de los alumnos.')) void accion(() => api(`/admin/consignas/${c.id}`, { metodo: 'DELETE' })); }}><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
      {c.tipo === 'opcion' ? (
        <div className="mt-4 space-y-2">
          {c.opciones.map((o, i) => {
            const n = c.respuestas.filter((r) => r.opcion === i).length;
            const pct = total ? Math.round((n / total) * 100) : 0;
            return (
              <div key={i}>
                <div className="flex justify-between text-sm"><span className="font-semibold">{String.fromCharCode(65 + i)}. {o}</span><span className="text-muted-foreground">{n} · {pct}%</span></div>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-accent transition-all duration-500" style={{ width: `${pct}%` }} /></div>
              </div>
            );
          })}
        </div>
      ) : (
        <ul className="mt-4 max-h-96 space-y-2 overflow-y-auto">
          {c.respuestas.map((r, i) => (
            <li key={i} className="rounded-xl bg-muted/60 px-3.5 py-2.5 text-sm">
              <span className="font-bold">{r.nombre}</span>
              <p className="mt-0.5 whitespace-pre-line text-foreground/80">{r.texto}</p>
            </li>
          ))}
          {total === 0 && <li className="text-sm text-muted-foreground">Todavía no respondió nadie.</li>}
        </ul>
      )}
    </div>
  );
}

export default function ModoClase() {
  const { id = '' } = useParams();
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState('');
  const [grande, setGrande] = useState(false);
  const [proyectar, setProyectar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const cerrarProyeccion = useCallback(() => {
    setProyectar(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, []);
  const abrirProyeccion = () => {
    setProyectar(true);
    void document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const cargar = useCallback(() => api<Datos>(`/admin/modulos/${id}/vivo`).then((d) => { setDatos(d); setError(''); }).catch((e) => setError(mensajeDe(e))), [id]);
  useEffect(() => {
    void cargar();
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void cargar(); }, 4000);
    return () => window.clearInterval(t);
  }, [cargar]);
  useEffect(() => {
    if (!grande) return;
    const cerrar = (e: KeyboardEvent) => { if (e.key === 'Escape') setGrande(false); };
    window.addEventListener('keydown', cerrar);
    return () => window.removeEventListener('keydown', cerrar);
  }, [grande]);

  // Al salir de la pantalla completa (la primera Esc la toma el navegador), se cierra también la proyección.
  useEffect(() => {
    const alCambiar = () => { if (!document.fullscreenElement) setProyectar(false); };
    document.addEventListener('fullscreenchange', alCambiar);
    return () => document.removeEventListener('fullscreenchange', alCambiar);
  }, []);

  if (error && !datos) return <div className="container py-12"><Aviso>{error}</Aviso></div>;
  if (!datos) return <Cargando />;
  const { encuentro: e, alumnos, consignas, pasos } = datos;
  const presentes = alumnos.filter((a) => a.presente_desde).length;
  const enlace = e.codigo_vivo ? `${window.location.host}/vivo/${e.codigo_vivo}` : '';
  const qr = e.codigo_vivo ? `/api/admin/modulos/${e.id}/qr.svg?c=${e.codigo_vivo}` : '';
  const abierta = consignas.find((c) => c.abierta);

  async function abrir(abierto: boolean) {
    setOcupado(true);
    try { await api(`/admin/modulos/${e.id}/vivo`, { body: { abierto } }); await cargar(); } catch (err) { toast.error(mensajeDe(err)); } finally { setOcupado(false); }
  }
  async function mostrarPaso(pasoId: string | null) {
    try { await api(`/admin/modulos/${e.id}/paso-actual`, { body: { paso_id: pasoId } }); await cargar(); } catch (err) { toast.error(mensajeDe(err)); }
  }
  function moverPaso(delta: 1 | -1) {
    const i = pasos.findIndex((p) => p.id === e.paso_actual);
    const j = i < 0 ? (delta > 0 ? 0 : -1) : i + delta;
    if (j >= 0 && j < pasos.length) void mostrarPaso(pasos[j].id);
  }
  async function marcar(a: Alumno, presente: boolean) {
    try { await api(`/admin/modulos/${e.id}/asistencia`, { body: { usuario_id: a.id, presente } }); await cargar(); } catch (err) { toast.error(mensajeDe(err)); }
  }

  return (
    <div className="container max-w-6xl space-y-6 py-8">
      <div>
        <Link to={`/admin/cursos/${e.curso_id}`} className="inline-flex items-center gap-1.5 text-sm font-bold text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> {e.curso_titulo}</Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="pildora">Modo clase</span>
            <h1 className="mt-3 text-3xl font-black leading-tight">{e.titulo}</h1>
            <p className="mt-1 font-semibold text-muted-foreground">{horario(e)}</p>
          </div>
          {e.vivo_abierto
            ? <button className="btn-secundario" disabled={ocupado} onClick={() => { if (window.confirm('¿Cerrar la asistencia? Nadie más va a poder dar el presente ni responder.')) void abrir(false); }}><Lock className="h-4 w-4" /> Cerrar la asistencia</button>
            : <button className="btn-primario" disabled={ocupado} onClick={() => void abrir(true)}>{ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockOpen className="h-4 w-4" />} Abrir la asistencia</button>}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        <div className="space-y-6">
          <div className="tarjeta p-5 text-center">
            {e.codigo_vivo ? (
              <>
                <img src={qr} alt={`QR para entrar a ${enlace}`} className="mx-auto aspect-square w-full max-w-[16rem] rounded-xl" />
                <p className="mt-3 font-mono text-3xl font-black tracking-[0.3em]">{e.codigo_vivo}</p>
                <p className="mt-1 text-xs text-muted-foreground">{enlace}</p>
                <p className={cn('mt-3 text-sm font-bold', e.vivo_abierto ? 'text-emerald-700' : 'text-muted-foreground')}>{e.vivo_abierto ? 'Abierto: están dando el presente' : 'Cerrado: el código no marca asistencia'}</p>
                <button className="btn-acento mt-4 w-full" onClick={() => setGrande(true)}><Expand className="h-4 w-4" /> Mostrar para compartir en Zoom</button>
              </>
            ) : (
              <p className="py-6 text-sm text-muted-foreground">Abrí la asistencia para generar el QR y el código de este encuentro. Conviene hacerlo al empezar la clase.</p>
            )}
          </div>

          <div className="tarjeta p-5">
            <h2 className="flex items-center gap-2 font-black"><Users className="h-4 w-4 text-accent" /> Presentes: {presentes} de {alumnos.length}</h2>
            <ul className="mt-3 max-h-[28rem] space-y-1 overflow-y-auto">
              {alumnos.map((a) => (
                <li key={a.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-muted/60">
                    <input type="checkbox" checked={!!a.presente_desde} onChange={(ev) => void marcar(a, ev.target.checked)} />
                    <span className="flex-1">{a.nombre} {a.apellido}</span>
                    {a.origen === 'manual' && <span className="text-xs text-muted-foreground">a mano</span>}
                  </label>
                </li>
              ))}
              {alumnos.length === 0 && <li className="text-sm text-muted-foreground">Todavía no hay inscriptos.</li>}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">Quien no pueda escanear, lo marcás acá.</p>
          </div>
        </div>

        <div className="space-y-4">
          <PanelPasos moduloId={e.id} pasos={pasos} actual={e.paso_actual} presentes={presentes} proyectando={proyectar}
            mostrar={mostrarPaso} alProyectar={abrirProyeccion} alCambiar={() => void cargar()} />
          {e.vivo_abierto ? <NuevaConsigna moduloId={e.id} alCrear={() => void cargar()} /> : <Aviso tipo="info">Para lanzar consignas, primero abrí la asistencia.</Aviso>}
          {consignas.map((c) => <TarjetaConsigna key={c.id} c={c} alCambiar={() => void cargar()} />)}
        </div>
      </div>

      {proyectar && (
        <Proyeccion pasos={pasos} actual={e.paso_actual} presentes={presentes} codigo={e.codigo_vivo} enlace={enlace} qr={qr}
          recursos={datos.recursos ?? []} consignas={consignas} alMover={moverPaso} alCerrar={cerrarProyeccion} />
      )}

      {grande && e.codigo_vivo && createPortal(
        <div className="fixed inset-0 z-[1000] flex flex-col items-center justify-center gap-6 bg-white p-8 text-center text-[#01101E]">
          <button className="absolute right-6 top-6 rounded-lg p-2 hover:bg-black/5" onClick={() => setGrande(false)} aria-label="Cerrar"><X className="h-6 w-6" /></button>
          <p className="text-2xl font-black md:text-4xl">Escaneá y das el presente</p>
          <img src={qr} alt="" className="aspect-square w-[min(60vh,80vw)]" />
          <p className="text-lg font-semibold">o entrá a <span className="font-black">{enlace}</span></p>
          <p className="font-mono text-5xl font-black tracking-[0.35em] md:text-7xl">{e.codigo_vivo}</p>
          {abierta && <p className="flex max-w-3xl items-center gap-2 text-lg font-bold text-[#4c93b5]"><CheckCircle2 className="h-5 w-5 shrink-0" /> Consigna abierta: {abierta.enunciado}</p>}
          <p className="text-sm text-black/50">{presentes} presentes · Esc para volver</p>
        </div>,
        document.body,
      )}
    </div>
  );
}

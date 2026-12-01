// Editor de un curso: datos y precio, temario (módulos y clases), examen y alumnos.

import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, ExternalLink, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { Aviso, Campo, Cargando, Vacio, useDatos } from '@/components/ui';
import { cn, fechaCorta } from '@/lib/util';

interface Clase { id: string; titulo: string; youtube_id: string | null; duracion_min: number; material: string; transcripcion: string; resumen: string }
interface Modulo { id: string; titulo: string; clases: Clase[] }
interface Pregunta { id?: string; enunciado: string; opciones: string[]; correcta: number; explicacion: string; activa?: boolean }
interface Curso {
  id: string; slug: string; titulo: string; descripcion_corta: string; descripcion: string; portada_url: string | null; docente: string; nivel: string;
  horas: number; estado: 'borrador' | 'publicado'; es_gratis: boolean; precio_usd_centavos: number; precio_ars_centavos: number;
  requiere_examen: boolean; nota_minima: number; preguntas_por_examen: number; modulos: Modulo[]; preguntas: Pregunta[];
}

const Interruptor = ({ activo, alCambiar, children }: { activo: boolean; alCambiar: (v: boolean) => void; children: React.ReactNode }) => (
  <label className="flex cursor-pointer items-start gap-3">
    <input type="checkbox" className="mt-1 h-4 w-4 accent-[hsl(var(--accent))]" checked={activo} onChange={(e) => alCambiar(e.target.checked)} />
    <span className="text-sm">{children}</span>
  </label>
);

// ---------------------------------------------------------------------------
// Datos del curso
// ---------------------------------------------------------------------------

function Datos({ curso, alGuardar }: { curso: Curso; alGuardar: () => void }) {
  const navegar = useNavigate();
  const [f, setF] = useState({
    titulo: curso.titulo, slug: curso.slug, descripcion_corta: curso.descripcion_corta, descripcion: curso.descripcion, portada_url: curso.portada_url ?? '',
    docente: curso.docente, nivel: curso.nivel, horas: curso.horas, es_gratis: curso.es_gratis,
    usd: curso.precio_usd_centavos / 100, ars: curso.precio_ars_centavos / 100,
    requiere_examen: curso.requiere_examen, nota_minima: curso.nota_minima, preguntas_por_examen: curso.preguntas_por_examen,
  });
  const [ocupado, setOcupado] = useState<string | null>(null);
  const poner = (cambios: Partial<typeof f>) => setF({ ...f, ...cambios });

  async function guardar(estado: Curso['estado'], accion: string) {
    setOcupado(accion);
    try {
      const { usd, ars, ...resto } = f;
      await api(`/admin/cursos/${curso.id}`, {
        metodo: 'PATCH',
        body: { ...resto, portada_url: f.portada_url.trim() || null, estado, precio_usd_centavos: Math.round((usd || 0) * 100), precio_ars_centavos: Math.round((ars || 0) * 100) },
      });
      toast.success(accion === 'publicar' ? 'Curso publicado: ya figura en el catálogo.' : accion === 'ocultar' ? 'El curso volvió a borrador y ya no figura en el catálogo.' : 'Cambios guardados.');
      alGuardar();
    } catch (e) {
      toast.error(mensajeDe(e));
    } finally {
      setOcupado(null);
    }
  }

  async function borrar() {
    if (!window.confirm(`¿Borrar el curso «${curso.titulo}» con todas sus clases y preguntas? No se puede deshacer.`)) return;
    try {
      await api(`/admin/cursos/${curso.id}`, { metodo: 'DELETE' });
      toast.success('Curso borrado.');
      navegar('/admin');
    } catch (e) {
      toast.error(mensajeDe(e));
    }
  }

  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); void guardar(curso.estado, 'guardar'); }} className="space-y-6">
      <div className="tarjeta space-y-4 p-6">
        <h2 className="font-bold">Presentación</h2>
        <Campo rotulo="Título"><input className="campo" required minLength={3} value={f.titulo} onChange={(e) => poner({ titulo: e.target.value })} /></Campo>
        <Campo rotulo="Dirección" ayuda={`El curso se abre en /cursos/${f.slug}. Si ya lo compartiste, cambiarla rompe los enlaces viejos.`}>
          <input className="campo font-mono" required value={f.slug} onChange={(e) => poner({ slug: e.target.value.toLowerCase() })} />
        </Campo>
        <Campo rotulo="Descripción corta" ayuda="Una o dos oraciones: es lo que se ve en la tarjeta del catálogo.">
          <input className="campo" maxLength={240} value={f.descripcion_corta} onChange={(e) => poner({ descripcion_corta: e.target.value })} />
        </Campo>
        <Campo rotulo="Descripción completa"><textarea className="campo min-h-36" value={f.descripcion} onChange={(e) => poner({ descripcion: e.target.value })} /></Campo>
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo rotulo="Docente"><input className="campo" required value={f.docente} onChange={(e) => poner({ docente: e.target.value })} /></Campo>
          <Campo rotulo="Nivel">
            <select className="campo" value={f.nivel} onChange={(e) => poner({ nivel: e.target.value })}>
              {['Inicial', 'Intermedio', 'Avanzado'].map((n) => <option key={n}>{n}</option>)}
            </select>
          </Campo>
          <Campo rotulo="Horas que acredita" ayuda="Figura en el certificado. 0 para no mostrarlo.">
            <input className="campo" type="number" min={0} value={f.horas} onChange={(e) => poner({ horas: Number(e.target.value) })} />
          </Campo>
        </div>
        <Campo rotulo="Imagen de portada (opcional)" ayuda="Enlace https a una imagen horizontal (16:9). Sin imagen se usa una placa con el monograma del estudio.">
          <input className="campo" type="url" placeholder="https://…" value={f.portada_url} onChange={(e) => poner({ portada_url: e.target.value })} />
        </Campo>
      </div>

      <div className="tarjeta space-y-4 p-6">
        <h2 className="font-bold">Precio</h2>
        <Interruptor activo={f.es_gratis} alCambiar={(v) => poner({ es_gratis: v })}>Curso gratuito <span className="text-muted-foreground">(igual exige crear una cuenta y confirmar el email)</span></Interruptor>
        {!f.es_gratis && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Precio en pesos (Mercado Pago)" ayuda="Para alumnos de Argentina. 0 para no ofrecerlo en pesos.">
              <input className="campo" type="number" min={0} step="1" value={f.ars} onChange={(e) => poner({ ars: Number(e.target.value) })} />
            </Campo>
            <Campo rotulo="Precio en dólares (Stripe)" ayuda="Para alumnos del exterior. 0 para no ofrecerlo en dólares.">
              <input className="campo" type="number" min={0} step="0.01" value={f.usd} onChange={(e) => poner({ usd: Number(e.target.value) })} />
            </Campo>
          </div>
        )}
      </div>

      <div className="tarjeta space-y-4 p-6">
        <h2 className="font-bold">Certificado</h2>
        <Interruptor activo={f.requiere_examen} alCambiar={(v) => poner({ requiere_examen: v })}>
          Exigir examen final <span className="text-muted-foreground">(si no, el certificado se emite al completar todas las clases)</span>
        </Interruptor>
        {f.requiere_examen && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Nota mínima para aprobar (sobre 100)"><input className="campo" type="number" min={1} max={100} value={f.nota_minima} onChange={(e) => poner({ nota_minima: Number(e.target.value) })} /></Campo>
            <Campo rotulo="Preguntas por examen" ayuda={`Se sortean entre las ${curso.preguntas.filter((p) => p.activa).length} preguntas activas cargadas en la pestaña Examen.`}>
              <input className="campo" type="number" min={1} max={100} value={f.preguntas_por_examen} onChange={(e) => poner({ preguntas_por_examen: Number(e.target.value) })} />
            </Campo>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primario" disabled={!!ocupado}>{ocupado === 'guardar' && <Loader2 className="h-4 w-4 animate-spin" />} Guardar cambios</button>
        {curso.estado === 'borrador'
          ? <button type="button" className="btn-secundario" disabled={!!ocupado} onClick={() => guardar('publicado', 'publicar')}>{ocupado === 'publicar' && <Loader2 className="h-4 w-4 animate-spin" />} Guardar y publicar</button>
          : <button type="button" className="btn-secundario" disabled={!!ocupado} onClick={() => guardar('borrador', 'ocultar')}>Pasar a borrador</button>}
        <button type="button" className="btn-peligro ml-auto" onClick={borrar}><Trash2 className="h-4 w-4" /> Borrar curso</button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Temario
// ---------------------------------------------------------------------------

function EditorClase({ clase, alGuardar }: { clase: Clase; alGuardar: () => void }) {
  const { capacidades } = useSesion();
  const [f, setF] = useState({
    titulo: clase.titulo, youtube: clase.youtube_id ? `https://youtu.be/${clase.youtube_id}` : '', duracion_min: clase.duracion_min,
    material: clase.material, transcripcion: clase.transcripcion, resumen: clase.resumen,
  });
  const [ocupado, setOcupado] = useState<string | null>(null);

  async function guardar(silencioso = false): Promise<boolean> {
    setOcupado((o) => o ?? 'guardar');
    try {
      await api(`/admin/clases/${clase.id}`, { metodo: 'PATCH', body: f });
      if (!silencioso) { toast.success('Clase guardada.'); alGuardar(); }
      return true;
    } catch (e) {
      toast.error(mensajeDe(e));
      return false;
    } finally {
      setOcupado(null);
    }
  }

  async function generarResumen() {
    if (f.resumen && !window.confirm('La clase ya tiene un resumen. ¿Reemplazarlo por uno nuevo de la IA?')) return;
    setOcupado('ia');
    // La IA lee lo guardado: primero se guarda la transcripción que haya en pantalla.
    if (!(await guardar(true))) return;
    setOcupado('ia');
    try {
      const { resumen } = await api(`/admin/clases/${clase.id}/generar-resumen`, { metodo: 'POST' });
      setF((previo) => ({ ...previo, resumen }));
      toast.success('Resumen propuesto. Revisalo y guardá la clase.');
    } catch (e) {
      toast.error(mensajeDe(e));
    } finally {
      setOcupado(null);
    }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void guardar(); }} className="space-y-4 border-t bg-muted/30 p-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <Campo rotulo="Título de la clase"><input className="campo" required value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Campo>
        <Campo rotulo="Duración (min)"><input className="campo" type="number" min={0} value={f.duracion_min} onChange={(e) => setF({ ...f, duracion_min: Number(e.target.value) })} /></Campo>
      </div>
      <Campo rotulo="Video de YouTube" ayuda="Subilo a YouTube con visibilidad «No listado» y pegá acá el enlace. (Con «Privado» YouTube no deja reproducirlo dentro de la plataforma.)">
        <input className="campo" placeholder="https://youtu.be/…" value={f.youtube} onChange={(e) => setF({ ...f, youtube: e.target.value })} />
      </Campo>
      <Campo rotulo="Material para el alumno" ayuda="Apuntes, enlaces, bibliografía. Texto simple; los enlaces quedan clicables.">
        <textarea className="campo min-h-28" value={f.material} onChange={(e) => setF({ ...f, material: e.target.value })} />
      </Campo>
      <Campo rotulo="Transcripción (no la ve el alumno)" ayuda="Pegá la transcripción del video (YouTube la genera en «Mostrar transcripción»). La usan el tutor, el resumen y las preguntas de examen.">
        <textarea className="campo min-h-28 font-mono text-xs" value={f.transcripcion} onChange={(e) => setF({ ...f, transcripcion: e.target.value })} />
      </Campo>
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="rotulo !mb-0">Resumen para el alumno</span>
          {capacidades.ia && (
            <button type="button" className="btn-secundario btn-chico" onClick={generarResumen} disabled={!!ocupado}>
              {ocupado === 'ia' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Proponer con IA
            </button>
          )}
        </div>
        <textarea className="campo min-h-28" value={f.resumen} onChange={(e) => setF({ ...f, resumen: e.target.value })} aria-label="Resumen para el alumno" />
      </div>
      <button className="btn-primario" disabled={!!ocupado}>{ocupado === 'guardar' && <Loader2 className="h-4 w-4 animate-spin" />} Guardar clase</button>
    </form>
  );
}

function Temario({ curso, recargar }: { curso: Curso; recargar: () => void }) {
  const [abierta, setAbierta] = useState<string | null>(null);

  async function accion(fn: () => Promise<unknown>) {
    try {
      await fn();
      recargar();
    } catch (e) {
      toast.error(mensajeDe(e));
    }
  }

  const reordenar = (modulos: Modulo[]) =>
    accion(() => api(`/admin/cursos/${curso.id}/orden`, { metodo: 'PUT', body: { modulos: modulos.map((m) => ({ id: m.id, clases: m.clases.map((c) => c.id) })) } }));

  function moverModulo(i: number, delta: number) {
    const copia = [...curso.modulos];
    const [m] = copia.splice(i, 1);
    copia.splice(i + delta, 0, m);
    void reordenar(copia);
  }

  /** Mueve la clase un lugar; al llegar al borde de un módulo pasa al módulo vecino. */
  function moverClase(mi: number, ci: number, delta: number) {
    const copia = curso.modulos.map((m) => ({ ...m, clases: [...m.clases] }));
    const [clase] = copia[mi].clases.splice(ci, 1);
    const destino = ci + delta;
    if (destino < 0) copia[mi - 1].clases.push(clase);
    else if (destino > copia[mi].clases.length) copia[mi + 1].clases.unshift(clase);
    else copia[mi].clases.splice(destino, 0, clase);
    void reordenar(copia);
  }

  function nuevoModulo() {
    const titulo = window.prompt('Título del módulo nuevo:');
    if (titulo?.trim()) void accion(() => api(`/admin/cursos/${curso.id}/modulos`, { body: { titulo: titulo.trim() } }));
  }

  function nuevaClase(m: Modulo) {
    const titulo = window.prompt(`Título de la clase nueva en «${m.titulo}»:`);
    if (titulo?.trim()) void accion(async () => { const { id } = await api(`/admin/modulos/${m.id}/clases`, { body: { titulo: titulo.trim() } }); setAbierta(id); });
  }

  const ultimoModulo = curso.modulos.length - 1;

  return (
    <div className="space-y-4">
      {curso.modulos.map((m, mi) => (
        <div key={m.id} className="tarjeta overflow-hidden">
          <div className="flex items-center gap-1 border-b bg-muted/50 px-4 py-2.5">
            <h2 className="flex-1 font-semibold">{mi + 1}. {m.titulo}</h2>
            <button className="btn-fantasma btn-chico" onClick={() => { const t = window.prompt('Título del módulo:', m.titulo); if (t?.trim()) void accion(() => api(`/admin/modulos/${m.id}`, { metodo: 'PATCH', body: { titulo: t.trim() } })); }}>Renombrar</button>
            <button className="btn-fantasma btn-chico" disabled={mi === 0} onClick={() => moverModulo(mi, -1)} aria-label="Subir módulo"><ArrowUp className="h-3.5 w-3.5" /></button>
            <button className="btn-fantasma btn-chico" disabled={mi === ultimoModulo} onClick={() => moverModulo(mi, 1)} aria-label="Bajar módulo"><ArrowDown className="h-3.5 w-3.5" /></button>
            <button className="btn-fantasma btn-chico" disabled={m.clases.length > 0} title={m.clases.length ? 'Primero mové o borrá sus clases' : 'Borrar módulo'}
              onClick={() => { if (window.confirm(`¿Borrar el módulo «${m.titulo}»?`)) void accion(() => api(`/admin/modulos/${m.id}`, { metodo: 'DELETE' })); }} aria-label="Borrar módulo"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>

          {m.clases.map((cl, ci) => (
            <div key={cl.id} className="border-b last:border-b-0">
              <div className="flex items-center gap-1 px-4 py-2">
                <button className="flex flex-1 items-center gap-2 py-1 text-left text-sm" onClick={() => setAbierta(abierta === cl.id ? null : cl.id)} aria-expanded={abierta === cl.id}>
                  {abierta === cl.id ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                  <span className="font-medium">{cl.titulo}</span>
                  {!cl.youtube_id && <span className="insignia bg-amber-100 text-amber-900">sin video</span>}
                  {!cl.transcripcion && <span className="insignia bg-muted text-muted-foreground">sin transcripción</span>}
                </button>
                <button className="btn-fantasma btn-chico" disabled={mi === 0 && ci === 0} onClick={() => moverClase(mi, ci, -1)} aria-label="Subir clase"><ArrowUp className="h-3.5 w-3.5" /></button>
                <button className="btn-fantasma btn-chico" disabled={mi === ultimoModulo && ci === m.clases.length - 1} onClick={() => moverClase(mi, ci, 1)} aria-label="Bajar clase"><ArrowDown className="h-3.5 w-3.5" /></button>
                <button className="btn-fantasma btn-chico" aria-label="Borrar clase"
                  onClick={() => { if (window.confirm(`¿Borrar la clase «${cl.titulo}»? También se borra el avance de los alumnos en ella.`)) void accion(() => api(`/admin/clases/${cl.id}`, { metodo: 'DELETE' })); }}><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
              {abierta === cl.id && <EditorClase key={cl.id} clase={cl} alGuardar={recargar} />}
            </div>
          ))}

          <button className="flex w-full items-center gap-2 px-4 py-3 text-sm font-semibold text-accent hover:bg-muted/50" onClick={() => nuevaClase(m)}><Plus className="h-4 w-4" /> Agregar clase</button>
        </div>
      ))}
      <button className="btn-secundario" onClick={nuevoModulo}><Plus className="h-4 w-4" /> Agregar módulo</button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Examen
// ---------------------------------------------------------------------------

const PREGUNTA_VACIA: Pregunta = { enunciado: '', opciones: ['', '', '', ''], correcta: 0, explicacion: '', activa: true };

function EditorPregunta({ inicial, alGuardar, alCancelar }: { inicial: Pregunta; alGuardar: (p: Pregunta) => Promise<void>; alCancelar: () => void }) {
  const [p, setP] = useState<Pregunta>({ ...inicial, opciones: [...inicial.opciones] });
  const [ocupado, setOcupado] = useState(false);
  const opcion = (i: number, valor: string) => setP({ ...p, opciones: p.opciones.map((o, j) => (j === i ? valor : o)) });

  return (
    <form className="space-y-3 border-t bg-muted/30 p-4" onSubmit={async (e) => { e.preventDefault(); setOcupado(true); await alGuardar(p).finally(() => setOcupado(false)); }}>
      <Campo rotulo="Enunciado"><textarea className="campo" required value={p.enunciado} onChange={(e) => setP({ ...p, enunciado: e.target.value })} /></Campo>
      <fieldset>
        <legend className="rotulo">Opciones <span className="font-normal text-muted-foreground">(marcá la correcta)</span></legend>
        <div className="space-y-2">
          {p.opciones.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="radio" name="correcta" checked={p.correcta === i} onChange={() => setP({ ...p, correcta: i })} className="h-4 w-4 accent-[hsl(var(--accent))]" aria-label={`La opción ${i + 1} es la correcta`} />
              <input className="campo" required value={o} onChange={(e) => opcion(i, e.target.value)} aria-label={`Opción ${i + 1}`} />
              {p.opciones.length > 2 && (
                <button type="button" className="btn-fantasma btn-chico" aria-label="Quitar opción"
                  onClick={() => setP({ ...p, opciones: p.opciones.filter((_, j) => j !== i), correcta: p.correcta > i ? p.correcta - 1 : p.correcta === i ? 0 : p.correcta })}><Trash2 className="h-3.5 w-3.5" /></button>
              )}
            </div>
          ))}
        </div>
        {p.opciones.length < 6 && <button type="button" className="mt-2 text-sm font-semibold text-accent" onClick={() => setP({ ...p, opciones: [...p.opciones, ''] })}>+ Agregar opción</button>}
      </fieldset>
      <Campo rotulo="Explicación (opcional)" ayuda="Se le muestra al alumno después de aprobar."><input className="campo" value={p.explicacion} onChange={(e) => setP({ ...p, explicacion: e.target.value })} /></Campo>
      <div className="flex gap-2">
        <button className="btn-primario" disabled={ocupado}>{ocupado && <Loader2 className="h-4 w-4 animate-spin" />} Guardar pregunta</button>
        <button type="button" className="btn-fantasma" onClick={alCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

function ExamenAdmin({ curso, recargar }: { curso: Curso; recargar: () => void }) {
  const { capacidades } = useSesion();
  const [editando, setEditando] = useState<string | null>(null); // id de pregunta o 'nueva'
  const [propuestas, setPropuestas] = useState<Array<Pregunta & { elegida: boolean }>>([]);
  const [generando, setGenerando] = useState(false);
  const [cantidad, setCantidad] = useState(8);
  const activas = curso.preguntas.filter((p) => p.activa).length;

  async function guardar(p: Pregunta, id?: string) {
    try {
      if (id) await api(`/admin/preguntas/${id}`, { metodo: 'PATCH', body: p });
      else await api(`/admin/cursos/${curso.id}/preguntas`, { body: { preguntas: [p] } });
      setEditando(null);
      recargar();
    } catch (e) {
      toast.error(mensajeDe(e));
    }
  }

  async function generar() {
    setGenerando(true);
    try {
      const d = await api(`/admin/cursos/${curso.id}/generar-preguntas`, { body: { cantidad } });
      setPropuestas(d.preguntas.map((p: Pregunta) => ({ ...p, elegida: true })));
    } catch (e) {
      toast.error(mensajeDe(e));
    } finally {
      setGenerando(false);
    }
  }

  async function sumarPropuestas() {
    const elegidas = propuestas.filter((p) => p.elegida).map(({ elegida: _e, ...p }) => ({ ...p, activa: true }));
    try {
      await api(`/admin/cursos/${curso.id}/preguntas`, { body: { preguntas: elegidas } });
      toast.success(`Se sumaron ${elegidas.length} preguntas al examen.`);
      setPropuestas([]);
      recargar();
    } catch (e) {
      toast.error(mensajeDe(e));
    }
  }

  return (
    <div className="space-y-4">
      {!curso.requiere_examen && <Aviso tipo="info">Este curso hoy no exige examen: el certificado se emite al completar las clases. Podés cargar preguntas igual y activar el examen en la pestaña Datos.</Aviso>}
      {curso.requiere_examen && activas < curso.preguntas_por_examen && (
        <Aviso>El examen toma {curso.preguntas_por_examen} preguntas y hay {activas} activas. Cargá más o bajá la cantidad en la pestaña Datos.</Aviso>
      )}

      {capacidades.ia && (
        <div className="tarjeta flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="flex-1 text-sm">
            <p className="font-semibold">Proponer preguntas con IA</p>
            <p className="text-muted-foreground">Las arma a partir de las transcripciones, apuntes y resúmenes de las clases. Nada se agrega sin tu revisión.</p>
          </div>
          <input type="number" min={1} max={20} className="campo w-20" value={cantidad} onChange={(e) => setCantidad(Number(e.target.value))} aria-label="Cantidad de preguntas" />
          <button className="btn-secundario shrink-0" onClick={generar} disabled={generando}>{generando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {generando ? 'Armando…' : 'Proponer'}</button>
        </div>
      )}

      {propuestas.length > 0 && (
        <div className="tarjeta border-accent/40 p-4">
          <h2 className="font-bold">Propuestas de la IA</h2>
          <p className="text-sm text-muted-foreground">Leelas con cuidado: desmarcá las que no sirvan. Después de sumarlas podés editarlas.</p>
          <div className="mt-3 space-y-3">
            {propuestas.map((p, i) => (
              <label key={i} className="flex cursor-pointer gap-3 rounded-md border p-3">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-[hsl(var(--accent))]" checked={p.elegida} onChange={(e) => setPropuestas(propuestas.map((x, j) => (j === i ? { ...x, elegida: e.target.checked } : x)))} />
                <div className="min-w-0 text-sm">
                  <p className="font-semibold">{p.enunciado}</p>
                  <ul className="mt-1.5 space-y-0.5">
                    {p.opciones.map((o, j) => <li key={j} className={j === p.correcta ? 'font-semibold text-exito' : 'text-muted-foreground'}>{j === p.correcta ? '✓' : '·'} {o}</li>)}
                  </ul>
                  {p.explicacion && <p className="mt-1.5 text-xs text-muted-foreground">{p.explicacion}</p>}
                </div>
              </label>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <button className="btn-primario" onClick={sumarPropuestas} disabled={!propuestas.some((p) => p.elegida)}>Sumar las {propuestas.filter((p) => p.elegida).length} elegidas</button>
            <button className="btn-fantasma" onClick={() => setPropuestas([])}>Descartar todas</button>
          </div>
        </div>
      )}

      <div className="tarjeta overflow-hidden">
        {curso.preguntas.length === 0 && editando !== 'nueva' && <p className="p-6 text-center text-sm text-muted-foreground">Todavía no hay preguntas cargadas.</p>}
        {curso.preguntas.map((p, i) => (
          <div key={p.id} className="border-b last:border-b-0">
            <div className="flex items-start gap-3 px-4 py-3">
              <div className={cn('min-w-0 flex-1 text-sm', !p.activa && 'opacity-50')}>
                <p className="font-semibold">{i + 1}. {p.enunciado}</p>
                <p className="mt-0.5 text-exito">✓ {p.opciones[p.correcta]}</p>
              </div>
              <button className="btn-fantasma btn-chico" onClick={() => void guardar({ ...p, activa: !p.activa }, p.id)}>{p.activa ? 'Desactivar' : 'Activar'}</button>
              <button className="btn-fantasma btn-chico" onClick={() => setEditando(editando === p.id ? null : p.id!)}>Editar</button>
              <button className="btn-fantasma btn-chico" aria-label="Borrar pregunta"
                onClick={async () => { if (!window.confirm('¿Borrar esta pregunta?')) return; try { await api(`/admin/preguntas/${p.id}`, { metodo: 'DELETE' }); recargar(); } catch (e) { toast.error(mensajeDe(e)); } }}><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
            {editando === p.id && <EditorPregunta inicial={p} alGuardar={(q) => guardar(q, p.id)} alCancelar={() => setEditando(null)} />}
          </div>
        ))}
        {editando === 'nueva' && <EditorPregunta inicial={PREGUNTA_VACIA} alGuardar={(q) => guardar(q)} alCancelar={() => setEditando(null)} />}
      </div>
      {editando !== 'nueva' && <button className="btn-secundario" onClick={() => setEditando('nueva')}><Plus className="h-4 w-4" /> Agregar pregunta</button>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Alumnos del curso
// ---------------------------------------------------------------------------

const ORIGEN: Record<string, string> = { gratis: 'Gratis', stripe: 'Stripe', mercadopago: 'Mercado Pago', simulado: 'Prueba', admin: 'Alta manual' };

function AlumnosCurso({ curso }: { curso: Curso }) {
  const { datos, error, cargando, recargar } = useDatos(() => api(`/admin/cursos/${curso.id}/alumnos`), [curso.id]);
  const [email, setEmail] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const totalClases = curso.modulos.reduce((n, m) => n + m.clases.length, 0);

  async function inscribir(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    try {
      await api(`/admin/cursos/${curso.id}/inscribir`, { body: { email } });
      toast.success(`${email} ya tiene acceso al curso.`);
      setEmail('');
      recargar();
    } catch (err) {
      toast.error(mensajeDe(err));
    } finally {
      setOcupado(false);
    }
  }

  async function cambiarEstado(a: any) {
    const baja = a.estado === 'activa';
    if (!window.confirm(baja ? `¿Quitarle el acceso al curso a ${a.email}? Su avance se conserva.` : `¿Devolverle el acceso al curso a ${a.email}?`)) return;
    try {
      await api(`/admin/inscripciones/${a.inscripcion_id}`, { metodo: 'PATCH', body: { estado: baja ? 'revocada' : 'activa' } });
      recargar();
    } catch (e) {
      toast.error(mensajeDe(e));
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={inscribir} className="tarjeta flex flex-col gap-2 p-4 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Campo rotulo="Dar acceso sin pasar por el pago" ayuda="Para becas, invitados o pagos por transferencia. La persona ya tiene que tener cuenta.">
            <input className="campo" type="email" required placeholder="email@ejemplo.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Campo>
        </div>
        <button className="btn-primario shrink-0 sm:mb-5" disabled={ocupado}>{ocupado && <Loader2 className="h-4 w-4 animate-spin" />} Inscribir</button>
      </form>
      {cargando && <Cargando />}
      {error && <Aviso>{error}</Aviso>}
      {datos?.alumnos.length === 0 && <Vacio titulo="Este curso todavía no tiene alumnos" />}
      {datos?.alumnos.length > 0 && (
        <div className="tarjeta overflow-x-auto">
          <table className="tabla">
            <thead><tr><th>Alumno</th><th>Ingresó por</th><th>Desde</th><th>Avance</th><th>Nota</th><th>Certificado</th><th></th></tr></thead>
            <tbody>
              {datos.alumnos.map((a: any) => (
                <tr key={a.inscripcion_id} className={a.estado === 'activa' ? '' : 'opacity-50'}>
                  <td><span className="font-semibold">{a.nombre} {a.apellido}</span><br /><span className="text-xs text-muted-foreground">{a.email}</span></td>
                  <td>{ORIGEN[a.origen]}</td>
                  <td className="whitespace-nowrap">{fechaCorta(a.created_at)}</td>
                  <td className="whitespace-nowrap">{a.clases_vistas}/{totalClases}</td>
                  <td>{a.mejor_nota ?? '—'}</td>
                  <td className="font-mono text-xs">{a.certificado ? <Link to={`/verificar/${a.certificado}`} className="hover:text-accent">{a.certificado}</Link> : '—'}</td>
                  <td className="text-right"><button className="btn-fantasma btn-chico" onClick={() => cambiarEstado(a)}>{a.estado === 'activa' ? 'Quitar acceso' : 'Devolver acceso'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

const PESTANAS = [{ id: 'datos', texto: 'Datos' }, { id: 'temario', texto: 'Temario' }, { id: 'examen', texto: 'Examen' }, { id: 'alumnos', texto: 'Alumnos' }] as const;

export default function AdminCurso() {
  const { id } = useParams();
  const { datos, error, recargar } = useDatos(() => api<{ curso: Curso }>(`/admin/cursos/${id}`), [id]);
  const [pestana, setPestana] = useState<(typeof PESTANAS)[number]['id']>('datos');

  // Un curso recién creado no tiene clases: lo natural es empezar por el temario.
  const [inicial, setInicial] = useState(true);
  useEffect(() => {
    if (datos && inicial) {
      setInicial(false);
      if (datos.curso.modulos.every((m) => m.clases.length === 0)) setPestana('temario');
    }
  }, [datos, inicial]);

  if (error) return <div className="container py-12"><Aviso>{error}</Aviso></div>;
  if (!datos) return <Cargando />;
  const curso = datos.curso;

  return (
    <div className="container max-w-5xl space-y-6 py-8">
      <div>
        <Link to="/admin" className="text-sm text-muted-foreground hover:text-foreground">← Administración</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">{curso.titulo}</h1>
          <span className={cn('insignia', curso.estado === 'publicado' ? 'bg-exito/10 text-exito' : 'bg-muted text-muted-foreground')}>{curso.estado === 'publicado' ? 'Publicado' : 'Borrador'}</span>
          <div className="ml-auto flex gap-2">
            <Link to={`/cursos/${curso.slug}`} className="btn-secundario btn-chico"><ExternalLink className="h-3.5 w-3.5" /> Ver página</Link>
            <Link to={`/aprender/${curso.slug}`} className="btn-secundario btn-chico"><ExternalLink className="h-3.5 w-3.5" /> Ver aula</Link>
          </div>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b" role="tablist">
        {PESTANAS.map((p) => (
          <button key={p.id} role="tab" aria-selected={p.id === pestana} onClick={() => setPestana(p.id)}
            className={cn('-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold', p.id === pestana ? 'border-accent text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
            {p.texto}
          </button>
        ))}
      </div>

      {pestana === 'datos' && <Datos key={JSON.stringify([curso.estado, curso.preguntas.length])} curso={curso} alGuardar={recargar} />}
      {pestana === 'temario' && <Temario curso={curso} recargar={recargar} />}
      {pestana === 'examen' && <ExamenAdmin curso={curso} recargar={recargar} />}
      {pestana === 'alumnos' && <AlumnosCurso curso={curso} />}
    </div>
  );
}

// Editor de un curso: datos y precio, temario (módulos y clases), examen y alumnos.

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CalendarClock, Gauge, Radio, Megaphone, ArrowDown, ArrowLeft, ArrowUp, Award, BadgeDollarSign, ChevronDown, ChevronRight, ClipboardCheck, ExternalLink, FileText, Download, ImageUp, Send, Video, ListVideo, Loader2, MonitorPlay, Plus, Settings2, Sparkles, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { Aviso, Campo, Cargando, Pestanas, Vacio, useDatos } from '@/components/ui';
import { Aro, FondoTecnico } from '@/components/efectos';
import { cn, fechaCorta, precioTexto } from '@/lib/util';
import { Persona, Tabla } from './Admin';
import { AdjuntosClase, ClasesDesdeVideos, EstadoVideo, PanelSubidas, VideoClase, type ClaseMedios } from './MediosClase';
import { alTerminarSubida } from '@/lib/subidas';
import { diaHasta } from '@/components/vivo';
import { AvisosCurso } from './Campus';

/** Bloque del formulario: ícono, título y contenido en una tarjeta amplia. */
function Seccion({ icono: Icono, titulo, bajada, children }: { icono: typeof Award; titulo: string; bajada?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-foreground/10 bg-card p-6 shadow-soft transition-shadow duration-500 focus-within:shadow-medium md:p-8">
      <header className="mb-6 flex items-center gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-accent"><Icono className="h-5 w-5" /></span>
        <div>
          <h2 className="text-lg font-black leading-tight">{titulo}</h2>
          {bajada && <p className="text-sm font-medium text-muted-foreground">{bajada}</p>}
        </div>
      </header>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

interface Clase extends ClaseMedios { vista_previa: boolean; duracion_min: number; material: string; transcripcion: string; resumen: string; transcripcion_auto: boolean; capitulos: { segundo: number; titulo: string }[] }
interface Modulo { id: string; titulo: string; clases: Clase[]; disponible_desde: string | null; inicio: string | null; fin: string | null; temas: string; vivo_abierto: boolean }
interface Pregunta { id?: string; enunciado: string; opciones: string[]; correcta: number; explicacion: string; activa?: boolean }
interface Curso {
  id: string; slug: string; titulo: string; descripcion_corta: string; descripcion: string; portada_url: string | null; docente: string; nivel: string;
  horas: number; estado: 'borrador' | 'publicado' | 'proximamente'; es_gratis: boolean; precio_usd_centavos: number; precio_ars_centavos: number; precio_lista_ars_centavos: number; cuotas_sin_interes: number;
  requiere_examen: boolean; nota_minima: number; preguntas_por_examen: number; modulos: Modulo[]; preguntas: Pregunta[];
  modalidad: 'grabado' | 'en_vivo'; fechas_texto: string; fecha_inicio: string | null; enlace_vivo: string | null; cupo: number | null; destacado: boolean; para_quien: string;
}

const Interruptor = ({ activo, alCambiar, children }: { activo: boolean; alCambiar: (v: boolean) => void; children: React.ReactNode }) => (
  <label className={cn('flex cursor-pointer items-center gap-4 rounded-2xl border-2 px-4 py-3.5 transition-all duration-300', activo ? 'border-accent/40 bg-accent/5' : 'border-foreground/10 hover:border-accent/30')}>
    <input type="checkbox" className="peer sr-only" checked={activo} onChange={(e) => alCambiar(e.target.checked)} />
    <span className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors duration-300 peer-focus-visible:ring-4 peer-focus-visible:ring-accent/30', activo ? 'bg-accent' : 'bg-foreground/20')}>
      <span className={cn('absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-300', activo && 'translate-x-5')} />
    </span>
    <span className="text-sm font-bold">{children}</span>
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
    usd: curso.precio_usd_centavos / 100, ars: curso.precio_ars_centavos / 100, lista: (curso.precio_lista_ars_centavos ?? 0) / 100, cuotas_sin_interes: curso.cuotas_sin_interes ?? 0,
    requiere_examen: curso.requiere_examen, nota_minima: curso.nota_minima, preguntas_por_examen: curso.preguntas_por_examen,
    modalidad: curso.modalidad, fechas_texto: curso.fechas_texto, para_quien: curso.para_quien ?? '', fecha_inicio: curso.fecha_inicio ?? '', enlace_vivo: curso.enlace_vivo ?? '',
    cupo: curso.cupo ? String(curso.cupo) : '', destacado: curso.destacado,
  });
  const [avisando, setAvisando] = useState(false);
  async function avisarInscriptos() {
    if (!window.confirm('¿Mandar por mail las fechas y el enlace de Zoom a todos los inscriptos? Se usa el enlace guardado.')) return;
    setAvisando(true);
    try {
      const r = await api<{ enviados: number; total: number }>(`/admin/cursos/${curso.id}/avisar-vivo`, { metodo: 'POST' });
      toast.success(`Enviado a ${r.enviados} de ${r.total} inscriptos.`);
    } catch (e) {
      toast.error(mensajeDe(e));
    } finally {
      setAvisando(false);
    }
  }
  const [ocupado, setOcupado] = useState<string | null>(null);
  const poner = (cambios: Partial<typeof f>) => setF({ ...f, ...cambios });

  async function guardar(estado: Curso['estado'], accion: string) {
    setOcupado(accion);
    try {
      const { usd, ars, lista, cupo, ...resto } = f;
      await api(`/admin/cursos/${curso.id}`, {
        metodo: 'PATCH',
        body: { ...resto, cupo: Number(cupo) > 0 ? Math.round(Number(cupo)) : null, portada_url: f.portada_url.trim() || null, estado, precio_usd_centavos: Math.round((usd || 0) * 100), precio_ars_centavos: Math.round((ars || 0) * 100), precio_lista_ars_centavos: Math.round((lista || 0) * 100) },
      });
      toast.success(accion === 'publicar' ? 'Curso publicado: ya figura en el catálogo.' : accion === 'proximamente' ? 'El curso figura en el catálogo como «próximamente», sin inscripción.' : accion === 'ocultar' ? 'El curso volvió a borrador y ya no figura en el catálogo.' : 'Cambios guardados.');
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
      <Seccion icono={FileText} titulo="Presentación" bajada="Lo que ve cualquiera en el catálogo y en la página del curso.">
        <Campo rotulo="Título"><input className="campo" required minLength={3} value={f.titulo} onChange={(e) => poner({ titulo: e.target.value })} /></Campo>
        <Campo rotulo="Dirección" ayuda={`El curso se abre en /cursos/${f.slug}. Si ya lo compartiste, cambiarla rompe los enlaces viejos.`}>
          <input className="campo font-mono" required value={f.slug} onChange={(e) => poner({ slug: e.target.value.toLowerCase() })} />
        </Campo>
        <Campo rotulo="Descripción corta" ayuda="Una o dos oraciones: es lo que se ve en la tarjeta del catálogo.">
          <input className="campo" maxLength={240} value={f.descripcion_corta} onChange={(e) => poner({ descripcion_corta: e.target.value })} />
        </Campo>
        <Campo rotulo="Descripción completa"><textarea className="campo min-h-36" value={f.descripcion} onChange={(e) => poner({ descripcion: e.target.value })} /></Campo>
        <Campo rotulo="Para quién es" ayuda="Dos o tres líneas sobre a quién está dirigido. Si queda vacío, la sección no se muestra.">
          <textarea className="campo min-h-20" maxLength={1200} value={f.para_quien} onChange={(e) => poner({ para_quien: e.target.value })} />
        </Campo>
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
        <Campo rotulo="Imagen de portada (opcional)" ayuda="Una imagen horizontal (16:9). Subila desde la computadora o pegá un enlace https. Sin imagen se usa una placa con el monograma del estudio.">
          <SubirPortada url={f.portada_url} alCambiar={(url) => poner({ portada_url: url })} />
        </Campo>
      </Seccion>

      <Seccion icono={Video} titulo="Modalidad" bajada="Grabado (clases en video) o en vivo por Zoom.">
        <Interruptor activo={f.modalidad === 'en_vivo'} alCambiar={(v) => poner({ modalidad: v ? 'en_vivo' : 'grabado' })}>Curso en vivo por Zoom <span className="text-muted-foreground">(las clases pueden no tener video; la grabación se carga después)</span></Interruptor>
        {f.modalidad === 'en_vivo' && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Cuándo es" ayuda="Así se muestra: «17 y 18 de diciembre», «17 y 18 de diciembre · 18 a 20 h».">
                <input className="campo" maxLength={160} value={f.fechas_texto} onChange={(e) => poner({ fechas_texto: e.target.value })} />
              </Campo>
              <Campo rotulo="Fecha del primer encuentro" ayuda="Pasada esta fecha deja de destacarse en el inicio.">
                <input className="campo" type="date" value={f.fecha_inicio} onChange={(e) => poner({ fecha_inicio: e.target.value })} />
              </Campo>
            </div>
            <Campo rotulo="Enlace de Zoom" ayuda="Solo lo ven los inscriptos (en el aula y en el mail). Lo podés cargar más adelante.">
              <input className="campo" type="url" placeholder="https://us06web.zoom.us/j/…" value={f.enlace_vivo} onChange={(e) => poner({ enlace_vivo: e.target.value })} />
            </Campo>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Cupo" ayuda="Se cumple de verdad: completo, no se aceptan más inscripciones. Vacío, sin límite. Lo podés subir cuando quieras.">
                <input className="campo" type="number" min={1} value={f.cupo} onChange={(e) => poner({ cupo: e.target.value })} />
              </Campo>
              <div className="sm:pt-7">
                <Interruptor activo={f.destacado} alCambiar={(v) => poner({ destacado: v })}>Destacar en el inicio</Interruptor>
              </div>
            </div>
            {curso.enlace_vivo && (
              <button type="button" onClick={avisarInscriptos} disabled={avisando} className="btn-secundario btn-chico">
                {avisando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Mandar el enlace de Zoom a los inscriptos
              </button>
            )}
          </>
        )}
      </Seccion>

      <Seccion icono={BadgeDollarSign} titulo="Precio" bajada="Gratis, en pesos, en dólares o en ambas monedas.">
        <Interruptor activo={f.es_gratis} alCambiar={(v) => poner({ es_gratis: v })}>Curso gratuito <span className="text-muted-foreground">(igual exige crear una cuenta)</span></Interruptor>
        {!f.es_gratis && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Precio en pesos (Mercado Pago)" ayuda="Para alumnos de Argentina. 0 para no ofrecerlo en pesos.">
              <input className="campo" type="number" min={0} step="1" value={f.ars} onChange={(e) => poner({ ars: Number(e.target.value) })} />
            </Campo>
            <Campo rotulo="Precio en dólares (Stripe)" ayuda="Para alumnos del exterior. 0 para no ofrecerlo en dólares.">
              <input className="campo" type="number" min={0} step="0.01" value={f.usd} onChange={(e) => poner({ usd: Number(e.target.value) })} />
            </Campo>
            <Campo rotulo="Precio de antes, en pesos (se muestra tachado)" ayuda={f.lista > f.ars && f.ars > 0 ? `Se va a ver «${Math.round((1 - f.ars / f.lista) * 100)}% de descuento». Se cobra el precio en pesos.` : 'Mayor que el precio en pesos para mostrarlo con descuento. 0 para no mostrar descuento.'}>
              <input className="campo" type="number" min={0} step="1" value={f.lista} onChange={(e) => poner({ lista: Number(e.target.value) })} />
            </Campo>
            <Campo rotulo="Cuotas sin interés (Mercado Pago)" ayuda="Solo el cartel en la página. Tienen que estar activadas en tu cuenta de Mercado Pago: si no, el alumno paga interés.">
              <select className="campo" value={f.cuotas_sin_interes} onChange={(e) => poner({ cuotas_sin_interes: Number(e.target.value) })}>
                <option value={0}>No mostrar</option>
                {[3, 6, 9, 12].map((n) => <option key={n} value={n}>{n} cuotas sin interés</option>)}
              </select>
            </Campo>
          </div>
        )}
      </Seccion>

      <Seccion icono={Award} titulo="Certificado" bajada="Qué tiene que cumplir el alumno para recibirlo.">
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
      </Seccion>

      {/* Barra de acciones siempre a mano */}
      <div className="sticky bottom-4 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-foreground/10 bg-card/90 p-3 shadow-strong backdrop-blur-xl">
        <button className="btn-primario" disabled={!!ocupado}>{ocupado === 'guardar' && <Loader2 className="h-4 w-4 animate-spin" />} Guardar cambios</button>
        {curso.estado !== 'publicado' && <button type="button" className="btn-acento" disabled={!!ocupado} onClick={() => guardar('publicado', 'publicar')}>{ocupado === 'publicar' && <Loader2 className="h-4 w-4 animate-spin" />} Guardar y publicar</button>}
        {curso.estado !== 'proximamente' && <button type="button" className="btn-secundario" disabled={!!ocupado} onClick={() => guardar('proximamente', 'proximamente')}>{ocupado === 'proximamente' && <Loader2 className="h-4 w-4 animate-spin" />} Mostrar como «próximamente»</button>}
        {curso.estado !== 'borrador' && <button type="button" className="btn-secundario" disabled={!!ocupado} onClick={() => guardar('borrador', 'ocultar')}>Pasar a borrador</button>}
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
    material: clase.material, transcripcion: clase.transcripcion, resumen: clase.resumen, vista_previa: clase.vista_previa,
  });
  const [ocupado, setOcupado] = useState<string | null>(null);

  // La transcripción automática llega mientras el formulario está abierto: si no se tocó, se actualiza sola.
  const transcripcionPrevia = useRef(clase.transcripcion);
  useEffect(() => {
    if (clase.transcripcion === transcripcionPrevia.current) return;
    setF((previo) => (previo.transcripcion === transcripcionPrevia.current ? { ...previo, transcripcion: clase.transcripcion, duracion_min: clase.duracion_min } : previo));
    transcripcionPrevia.current = clase.transcripcion;
  }, [clase.transcripcion, clase.duracion_min]);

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
    <form onSubmit={(e) => { e.preventDefault(); void guardar(); }} className="animate-fade-in space-y-5 border-t border-accent/20 px-5 py-6 md:px-8">
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <Campo rotulo="Título de la clase"><input className="campo" required value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Campo>
        <Campo rotulo="Duración (min)"><input className="campo" type="number" min={0} value={f.duracion_min} onChange={(e) => setF({ ...f, duracion_min: Number(e.target.value) })} /></Campo>
      </div>
      <div>
        <span className="rotulo">Video de la clase</span>
        <VideoClase clase={clase} recargar={alGuardar} />
        {!clase.video && (
          <details className="mt-3 rounded-xl border bg-background/60 px-4 py-3 text-sm" open={!!f.youtube}>
            <summary className="cursor-pointer font-semibold text-muted-foreground">O usar un video de YouTube</summary>
            <div className="mt-3">
              <Campo rotulo="Enlace de YouTube" ayuda="Solo si no subís el video acá. Tiene que estar «No listado» (con «Privado» no se puede ver dentro de la plataforma). Si subís un video, se usa el subido.">
                <input className="campo" placeholder="https://youtu.be/…" value={f.youtube} onChange={(e) => setF({ ...f, youtube: e.target.value })} />
              </Campo>
            </div>
          </details>
        )}
      </div>
      <div>
        <span className="rotulo">Archivos para descargar</span>
        <AdjuntosClase clase={clase} recargar={alGuardar} />
      </div>
      <Campo rotulo="Material para el alumno" ayuda="Apuntes, enlaces, bibliografía. Texto simple; los enlaces quedan clicables.">
        <textarea className="campo min-h-28" value={f.material} onChange={(e) => setF({ ...f, material: e.target.value })} />
      </Campo>
      {clase.capitulos.length > 0 && (
        <div>
          <span className="rotulo">Capítulos (los propone la IA con la transcripción)</span>
          <ol className="grid gap-1 rounded-xl border bg-background/60 p-3 text-sm sm:grid-cols-2">
            {clase.capitulos.map((c) => <li key={c.segundo} className="flex gap-3"><span className="w-12 shrink-0 font-mono text-xs text-accent">{Math.floor(c.segundo / 60)}:{String(c.segundo % 60).padStart(2, '0')}</span>{c.titulo}</li>)}
          </ol>
        </div>
      )}
      <label className="flex items-start gap-3 rounded-xl border bg-background/60 p-3 text-sm">
        <input type="checkbox" className="mt-0.5" checked={f.vista_previa} onChange={(e) => setF({ ...f, vista_previa: e.target.checked })} />
        <span><span className="font-bold">Clase de muestra.</span> Su video se ve gratis, sin cuenta, desde la página del curso («Ver gratis»). Conviene una o dos clases cortas que muestren cómo es el curso. Solo funciona con video subido a la plataforma.</span>
      </label>
      <Campo rotulo="Transcripción (no la ve el alumno)" ayuda={clase.transcripcion_auto ? 'Se completó sola a partir del video. Podés corregirla; si la cambiás, un video nuevo ya no la pisa. La usan el tutor, el resumen y las preguntas de examen.' : 'Con un video subido se completa sola. Si usás YouTube, pegala acá (YouTube la genera en «Mostrar transcripción»). La usan el tutor, el resumen y las preguntas de examen.'}>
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

const ZONA_AR = 'America/Argentina/Buenos_Aires';
const fechaAR = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: ZONA_AR }) : '');
const horaAR = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { timeZone: ZONA_AR, hour: '2-digit', minute: '2-digit' }) : '');

/** Curso en vivo: fecha, hora y temas del encuentro, y el acceso al modo clase. */
function EditorEncuentro({ m, alGuardar }: { m: Modulo; alGuardar: () => void }) {
  const [fecha, setFecha] = useState(fechaAR(m.inicio));
  const [desde, setDesde] = useState(horaAR(m.inicio) || '15:00');
  const [hasta, setHasta] = useState(horaAR(m.fin) || '17:30');
  const [temas, setTemas] = useState(m.temas);
  const [ocupado, setOcupado] = useState(false);
  const cambiado = fecha !== fechaAR(m.inicio) || (fecha && (desde !== horaAR(m.inicio) || hasta !== horaAR(m.fin))) || temas !== m.temas;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    try {
      // La Argentina no tiene horario de verano: siempre -03:00.
      const iso = (h: string) => new Date(`${fecha}T${h}:00-03:00`).toISOString();
      await api(`/admin/modulos/${m.id}`, { metodo: 'PATCH', body: { inicio: fecha ? iso(desde) : null, fin: fecha ? iso(hasta) : null, temas } });
      toast.success('Encuentro guardado.');
      alGuardar();
    } catch (err) {
      toast.error(mensajeDe(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={guardar} className="grid gap-4 border-b bg-accent/[0.03] px-5 py-5 md:grid-cols-[15rem_1fr]">
      <div className="space-y-3">
        <Campo rotulo="Día"><input type="date" className="campo" value={fecha} onChange={(e) => setFecha(e.target.value)} /></Campo>
        <div className="grid grid-cols-2 gap-2">
          <Campo rotulo="Desde"><input type="time" className="campo" value={desde} onChange={(e) => setDesde(e.target.value)} /></Campo>
          <Campo rotulo="Hasta"><input type="time" className="campo" value={hasta} onChange={(e) => setHasta(e.target.value)} /></Campo>
        </div>
        <p className="text-xs text-muted-foreground">Hora de la Argentina. El botón de Zoom del aula se habilita 15 minutos antes.</p>
      </div>
      <div className="flex flex-col gap-3">
        <Campo rotulo="Qué se va a ver" ayuda="Un tema por línea. Si lo dejás vacío, el aula muestra los títulos de las clases sin video de este módulo.">
          <textarea className="campo min-h-32" value={temas} maxLength={4000} onChange={(e) => setTemas(e.target.value)} placeholder={m.clases.filter((c) => !c.video).map((c) => c.titulo).join('\n')} />
        </Campo>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primario btn-chico" disabled={ocupado || !cambiado}>{ocupado && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Guardar encuentro</button>
          <Link to={`/admin/vivo/${m.id}`} className="btn-acento btn-chico"><Radio className="h-3.5 w-3.5" /> Modo clase{m.vivo_abierto ? ' · abierto' : ''}</Link>
          <span className="text-xs text-muted-foreground">QR de asistencia y consignas durante el Zoom.</span>
        </div>
      </div>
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

  // Mientras haya videos subiéndose o preparándose, el temario se actualiza solo.
  const preparando = curso.modulos.some((m) => m.clases.some((c) => c.video_pendiente?.estado === 'procesando'));
  const recargarRef = useRef(recargar);
  recargarRef.current = recargar;
  useEffect(() => { const quitar = alTerminarSubida(() => recargarRef.current()); return () => { quitar(); }; }, []);
  useEffect(() => {
    if (!preparando) return;
    const t = window.setInterval(() => recargarRef.current(), 5000);
    return () => window.clearInterval(t);
  }, [preparando]);

  return (
    <div className="space-y-4">
      {curso.modulos.map((m, mi) => (
        <div key={m.id} className="overflow-hidden rounded-3xl border border-foreground/10 bg-card shadow-soft transition-shadow duration-500 hover:shadow-medium">
          <div className="flex items-center gap-1 border-b bg-foreground/[0.025] px-5 py-3.5">
            <span className="mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-sm font-black text-white">{String(mi + 1).padStart(2, '0')}</span>
            <h2 className="flex-1 font-black leading-tight">{m.titulo}<span className="block text-xs font-semibold text-muted-foreground">{m.clases.length} {m.clases.length === 1 ? 'clase' : 'clases'}{m.disponible_desde ? ` · se habilita el ${new Date(m.disponible_desde).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}</span></h2>
            <button className="btn-fantasma btn-chico" title="Desde cuándo lo ven los alumnos" onClick={() => {
              const previo = m.disponible_desde ? new Date(m.disponible_desde) : null;
              const sugerido = previo ? `${previo.getDate()}/${previo.getMonth() + 1}/${previo.getFullYear()} ${previo.getHours()}:${String(previo.getMinutes()).padStart(2, '0')}` : '';
              const t = window.prompt('¿Desde cuándo lo ven los alumnos? Escribí día/mes/año y hora (ej. 15/1/2027 9:00). Dejalo vacío para que esté siempre disponible.', sugerido);
              if (t === null) return;
              let fecha: string | null = null;
              if (t.trim()) {
                const x = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2})(?::(\d{2}))?)?$/.exec(t.trim());
                if (!x) { toast.error('No entendí la fecha. Usá día/mes/año y hora, por ejemplo 15/1/2027 9:00.'); return; }
                fecha = new Date(Number(x[3]), Number(x[2]) - 1, Number(x[1]), Number(x[4] ?? 0), Number(x[5] ?? 0)).toISOString();
              }
              void accion(() => api(`/admin/modulos/${m.id}`, { metodo: 'PATCH', body: { disponible_desde: fecha } }));
            }}><CalendarClock className="h-3.5 w-3.5" /> {m.disponible_desde ? 'Fecha' : 'Programar'}</button>
            <button className="btn-fantasma btn-chico" onClick={() => { const t = window.prompt('Título del módulo:', m.titulo); if (t?.trim()) void accion(() => api(`/admin/modulos/${m.id}`, { metodo: 'PATCH', body: { titulo: t.trim() } })); }}>Renombrar</button>
            <button className="btn-fantasma btn-chico" disabled={mi === 0} onClick={() => moverModulo(mi, -1)} aria-label="Subir módulo"><ArrowUp className="h-3.5 w-3.5" /></button>
            <button className="btn-fantasma btn-chico" disabled={mi === ultimoModulo} onClick={() => moverModulo(mi, 1)} aria-label="Bajar módulo"><ArrowDown className="h-3.5 w-3.5" /></button>
            <button className="btn-fantasma btn-chico" disabled={m.clases.length > 0} title={m.clases.length ? 'Primero mové o borrá sus clases' : 'Borrar módulo'}
              onClick={() => { if (window.confirm(`¿Borrar el módulo «${m.titulo}»?`)) void accion(() => api(`/admin/modulos/${m.id}`, { metodo: 'DELETE' })); }} aria-label="Borrar módulo"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
          {curso.modalidad === 'en_vivo' && <EditorEncuentro key={`${m.id}${m.inicio}${m.fin}${m.temas}`} m={m} alGuardar={recargar} />}

          {m.clases.map((cl, ci) => (
            <div key={cl.id} className={cn('border-b transition-colors duration-300', abierta === cl.id ? 'bg-accent/[0.04]' : 'hover:bg-foreground/[0.02]')}>
              <div className="flex items-center gap-1 px-5 py-2.5">
                <button className="flex flex-1 flex-wrap items-center gap-2 py-1.5 text-left text-sm" onClick={() => setAbierta(abierta === cl.id ? null : cl.id)} aria-expanded={abierta === cl.id}>
                  {abierta === cl.id ? <ChevronDown className="h-4 w-4 shrink-0 text-accent" /> : <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
                  <span className="font-bold">{cl.titulo}</span>
                  <EstadoVideo clase={cl} />
                  {(() => { const n = cl.adjuntos.filter((a) => a.estado === 'listo').length; return n > 0 && <span className="insignia bg-muted text-muted-foreground">{n} {n === 1 ? 'archivo' : 'archivos'}</span>; })()}
                  {!cl.transcripcion && <span className="insignia bg-muted text-muted-foreground">sin transcripción</span>}
                  {cl.vista_previa && <span className="insignia bg-emerald-100 text-emerald-800">muestra gratis</span>}
                </button>
                <button className="btn-fantasma btn-chico" disabled={mi === 0 && ci === 0} onClick={() => moverClase(mi, ci, -1)} aria-label="Subir clase"><ArrowUp className="h-3.5 w-3.5" /></button>
                <button className="btn-fantasma btn-chico" disabled={mi === ultimoModulo && ci === m.clases.length - 1} onClick={() => moverClase(mi, ci, 1)} aria-label="Bajar clase"><ArrowDown className="h-3.5 w-3.5" /></button>
                <button className="btn-fantasma btn-chico" aria-label="Borrar clase"
                  onClick={() => { if (window.confirm(`¿Borrar la clase «${cl.titulo}»? También se borra el avance de los alumnos en ella.`)) void accion(() => api(`/admin/clases/${cl.id}`, { metodo: 'DELETE' })); }}><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
              {abierta === cl.id && <EditorClase key={cl.id} clase={cl} alGuardar={recargar} />}
            </div>
          ))}

          <button className="group flex w-full items-center gap-3 px-5 py-4 text-sm font-bold text-accent transition-colors hover:bg-accent/5" onClick={() => nuevaClase(m)}>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/10 transition-all duration-300 group-hover:rotate-90 group-hover:bg-accent group-hover:text-white"><Plus className="h-4 w-4" /></span> Agregar clase
          </button>
          <ClasesDesdeVideos moduloId={m.id} alCrear={recargar} />
        </div>
      ))}
      <button className="group flex w-full items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-foreground/15 py-5 text-sm font-bold text-muted-foreground transition-all duration-300 hover:border-accent/50 hover:bg-accent/5 hover:text-accent" onClick={nuevoModulo}>
        <Plus className="h-4 w-4 transition-transform duration-300 group-hover:rotate-90" /> Agregar módulo
      </button>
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
    <form className="animate-fade-in space-y-4 border-t border-accent/20 bg-accent/[0.04] px-5 py-6 md:px-8" onSubmit={async (e) => { e.preventDefault(); setOcupado(true); await alGuardar(p).finally(() => setOcupado(false)); }}>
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
        <div className="relative flex flex-col gap-4 overflow-hidden rounded-3xl bg-gradient-to-br from-[#01101e] via-[#12324a] to-[#3c7998] p-6 text-white shadow-medium sm:flex-row sm:items-center">
          <div className="grilla-tec-oscura pointer-events-none absolute inset-0" aria-hidden />
          <span className="cristal relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-accent-claro"><Sparkles className="h-6 w-6" /></span>
          <div className="relative flex-1 text-sm">
            <p className="text-base font-black">Proponer preguntas con IA</p>
            <p className="font-medium text-white/70">Las arma a partir de las transcripciones, apuntes y resúmenes de las clases. Nada se agrega sin tu revisión.</p>
          </div>
          <input type="number" min={1} max={20} className="campo relative w-20 border-white/20 bg-white/10 text-center text-white" value={cantidad} onChange={(e) => setCantidad(Number(e.target.value))} aria-label="Cantidad de preguntas" />
          <button className="btn-acento relative shrink-0" onClick={generar} disabled={generando}>{generando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {generando ? 'Armando…' : 'Proponer'}</button>
        </div>
      )}

      {propuestas.length > 0 && (
        <div className="animate-fade-in-up rounded-3xl border-2 border-accent/40 bg-card p-6 shadow-medium">
          <h2 className="text-lg font-black">Propuestas de la IA</h2>
          <p className="text-sm text-muted-foreground">Leelas con cuidado: desmarcá las que no sirvan. Después de sumarlas podés editarlas.</p>
          <div className="mt-3 space-y-3">
            {propuestas.map((p, i) => (
              <label key={i} className={cn('flex animate-fade-in-up cursor-pointer gap-3 rounded-2xl border-2 p-4 transition-all duration-300', p.elegida ? 'border-accent/40 bg-accent/5' : 'border-foreground/10 opacity-60')} style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}>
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

      <div className="overflow-hidden rounded-3xl border border-foreground/10 bg-card shadow-soft">
        {curso.preguntas.length === 0 && editando !== 'nueva' && <p className="p-10 text-center text-sm font-medium text-muted-foreground">Todavía no hay preguntas cargadas.</p>}
        {curso.preguntas.map((p, i) => (
          <div key={p.id} className="border-b transition-colors duration-300 last:border-b-0 hover:bg-foreground/[0.02]">
            <div className="flex items-start gap-3 px-5 py-4">
              <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-black', p.activa ? 'bg-accent/10 text-accent' : 'bg-foreground/5 text-muted-foreground')}>{i + 1}</span>
              <div className={cn('min-w-0 flex-1 text-sm', !p.activa && 'opacity-50')}>
                <p className="font-bold leading-snug">{p.enunciado}</p>
                <p className="mt-1 font-medium text-exito">✓ {p.opciones[p.correcta]}</p>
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
// Test de nivelación
// ---------------------------------------------------------------------------

interface PreguntaPerfil { id?: string; enunciado: string; opciones: string[]; multiple: boolean; con_otro: boolean; activa: boolean }
interface RespuestaPerfil { opciones: number[]; otro: string | null }
interface DatosNivelacion {
  preguntas: PreguntaPerfil[];
  respuestas: { nombre: string; apellido: string; email: string; respuestas: Record<string, RespuestaPerfil>; updated_at: string }[];
  inscriptos: number;
  hasta: string | null;
}

const PERFIL_VACIA: PreguntaPerfil = { enunciado: '', opciones: [], multiple: false, con_otro: false, activa: true };

function EditorPerfil({ inicial, alGuardar, alCancelar }: { inicial: PreguntaPerfil; alGuardar: (p: PreguntaPerfil) => Promise<void>; alCancelar: () => void }) {
  const [p, setP] = useState(inicial);
  const [texto, setTexto] = useState(inicial.opciones.join('\n'));
  const [guardando, setGuardando] = useState(false);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    await alGuardar({ ...p, opciones: texto.split('\n').map((o) => o.trim()).filter(Boolean) });
    setGuardando(false);
  }
  return (
    <form onSubmit={enviar} className="space-y-4 border-t bg-foreground/[.02] px-5 py-5">
      <Campo rotulo="Pregunta">
        <input className="campo" maxLength={500} value={p.enunciado} onChange={(e) => setP({ ...p, enunciado: e.target.value })} placeholder="Ej.: ¿A qué te dedicás?" />
      </Campo>
      <Campo rotulo="Opciones" ayuda="Una por línea, hasta 12.">
        <textarea className="campo min-h-32" value={texto} onChange={(e) => setTexto(e.target.value)} />
      </Campo>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium">
        <label className="flex items-center gap-2"><input type="checkbox" checked={p.multiple} onChange={(e) => setP({ ...p, multiple: e.target.checked })} /> Se pueden marcar varias</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={p.con_otro} onChange={(e) => setP({ ...p, con_otro: e.target.checked })} /> Sumar «Otro» con texto libre</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={p.activa} onChange={(e) => setP({ ...p, activa: e.target.checked })} /> Activa</label>
      </div>
      <div className="flex gap-2">
        <button className="btn-primario btn-chico" disabled={guardando}>{guardando && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Guardar</button>
        <button type="button" className="btn-fantasma btn-chico" onClick={alCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

/** Para cada pregunta, cuántos eligieron cada opción y qué escribieron en «Otro». */
function ResumenPerfil({ datos }: { datos: DatosNivelacion }) {
  const total = datos.respuestas.length;
  return (
    <div className="space-y-4">
      {datos.preguntas.filter((p) => p.activa).map((p, i) => {
        const conteo = p.opciones.map((_, j) => datos.respuestas.filter((r) => r.respuestas[p.id!]?.opciones.includes(j)).length);
        const otros = datos.respuestas.map((r) => r.respuestas[p.id!]?.otro).filter((o): o is string => Boolean(o));
        const filas = p.opciones.map((o, j) => ({ o, n: conteo[j]! }));
        if (p.con_otro) filas.push({ o: 'Otro', n: otros.length });
        const orden = [...filas].sort((a, b) => b.n - a.n);
        return (
          <div key={p.id} className="rounded-3xl border border-foreground/10 bg-card p-5 shadow-soft">
            <p className="font-black leading-snug">{i + 1}. {p.enunciado}</p>
            {p.multiple && <p className="text-xs text-muted-foreground">Varias respuestas por persona: los porcentajes no suman 100.</p>}
            <div className="mt-3 space-y-2">
              {orden.map(({ o, n }) => {
                const pct = total ? Math.round((n / total) * 100) : 0;
                return (
                  <div key={o} className="text-sm">
                    <div className="flex justify-between gap-3"><span className="font-medium">{o}</span><span className="tabular-nums text-muted-foreground">{n} · {pct} %</span></div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-foreground/5"><div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} /></div>
                  </div>
                );
              })}
            </div>
            {otros.length > 0 && (
              <div className="mt-4 rounded-2xl bg-foreground/[.03] p-3 text-sm">
                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">En «Otro» escribieron</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">{otros.map((o, k) => <li key={k}>{o}</li>)}</ul>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function NivelacionAdmin({ curso }: { curso: Curso }) {
  const { datos, error, recargar } = useDatos(() => api<DatosNivelacion>(`/admin/cursos/${curso.id}/nivelacion`), [curso.id]);
  const [editando, setEditando] = useState<string | null>(null);
  const [ver, setVer] = useState<'resumen' | 'preguntas' | 'personas'>('resumen');

  if (error) return <Aviso>{error}</Aviso>;
  if (!datos) return <Cargando />;
  const activas = datos.preguntas.filter((p) => p.activa);
  const textoDe = (p: PreguntaPerfil, r: RespuestaPerfil | undefined) =>
    r ? [...r.opciones.map((j) => p.opciones[j]), ...(r.otro ? [`Otro: ${r.otro}`] : [])].join(', ') : '—';

  async function guardar(p: PreguntaPerfil, id?: string) {
    try {
      const cuerpo = { enunciado: p.enunciado, opciones: p.opciones, multiple: p.multiple, con_otro: p.con_otro, activa: p.activa };
      if (id) await api(`/admin/nivelacion/${id}`, { metodo: 'PATCH', body: cuerpo });
      else await api(`/admin/cursos/${curso.id}/nivelacion`, { body: { preguntas: [cuerpo] } });
      setEditando(null);
      recargar();
    } catch (e) {
      toast.error(mensajeDe(e));
    }
  }

  return (
    <div className="space-y-6">
      <Aviso tipo="info">
        Preguntas de perfil, sin respuestas correctas: a qué se dedica cada uno, qué IA usa y para qué. Aparece en el aula cuando hay al menos una pregunta activa,
        y el mail de inscripción invita a hacerlo{datos.hasta ? ` hasta el ${diaHasta(datos.hasta)}` : ''}. No cuenta para el certificado.
      </Aviso>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-3xl border border-foreground/10 bg-card p-5 shadow-soft"><p className="text-3xl font-black">{datos.respuestas.length}</p><p className="text-sm font-bold">Respondieron</p></div>
        <div className="rounded-3xl border border-foreground/10 bg-card p-5 shadow-soft"><p className="text-3xl font-black">{Math.max(0, datos.inscriptos - datos.respuestas.length)}</p><p className="text-sm font-bold">Inscriptos sin responder</p></div>
        <div className="rounded-3xl border border-foreground/10 bg-card p-5 shadow-soft"><p className="text-3xl font-black">{activas.length}</p><p className="text-sm font-bold">Preguntas activas</p></div>
      </div>

      <Pestanas
        activa={ver}
        alCambiar={setVer}
        opciones={[{ id: 'resumen', texto: 'Resumen' }, { id: 'personas', texto: 'Por persona', cuenta: datos.respuestas.length }, { id: 'preguntas', texto: 'Preguntas', cuenta: activas.length }] as const}
      />

      {ver === 'resumen' && (datos.respuestas.length === 0
        ? <Vacio titulo="Todavía no respondió nadie">Cuando los inscriptos respondan, acá vas a ver cómo se compone el grupo.</Vacio>
        : <ResumenPerfil datos={datos} />)}

      {ver === 'personas' && (datos.respuestas.length === 0
        ? <Vacio titulo="Todavía no respondió nadie">Acá vas a ver las respuestas de cada uno.</Vacio>
        : (
          <Tabla>
            <thead><tr><th>Alumno</th>{activas.map((p, i) => <th key={p.id} title={p.enunciado}>{i + 1}. {p.enunciado.length > 28 ? `${p.enunciado.slice(0, 28)}…` : p.enunciado}</th>)}<th>Fecha</th></tr></thead>
            <tbody>
              {datos.respuestas.map((r, i) => (
                <tr key={i}>
                  <td><span className="font-bold">{r.nombre} {r.apellido}</span><br /><span className="text-xs text-muted-foreground">{r.email}</span></td>
                  {activas.map((p) => <td key={p.id} className="text-sm">{textoDe(p, r.respuestas[p.id!])}</td>)}
                  <td>{fechaCorta(r.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        ))}

      {ver === 'preguntas' && (
        <>
          <div className="overflow-hidden rounded-3xl border border-foreground/10 bg-card shadow-soft">
            {datos.preguntas.length === 0 && editando !== 'nueva' && <p className="p-10 text-center text-sm font-medium text-muted-foreground">Todavía no hay preguntas.</p>}
            {datos.preguntas.map((p, i) => (
              <div key={p.id} className="border-b last:border-b-0">
                <div className="flex items-start gap-3 px-5 py-4">
                  <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-black', p.activa ? 'bg-accent/10 text-accent' : 'bg-foreground/5 text-muted-foreground')}>{i + 1}</span>
                  <div className={cn('min-w-0 flex-1 text-sm', !p.activa && 'opacity-50')}>
                    <p className="font-bold leading-snug">{p.enunciado}</p>
                    <p className="mt-1 text-muted-foreground">{p.opciones.join(' · ')}{p.con_otro ? ' · Otro' : ''}</p>
                    <p className="mt-1 text-xs font-semibold text-muted-foreground">{p.multiple ? 'Varias respuestas' : 'Una respuesta'}{p.activa ? '' : ' · Desactivada'}</p>
                  </div>
                  <button className="btn-fantasma btn-chico" onClick={() => void guardar({ ...p, activa: !p.activa }, p.id)}>{p.activa ? 'Desactivar' : 'Activar'}</button>
                  <button className="btn-fantasma btn-chico" onClick={() => setEditando(editando === p.id ? null : p.id!)}>Editar</button>
                  <button className="btn-fantasma btn-chico" aria-label="Borrar pregunta"
                    onClick={async () => { if (!window.confirm('¿Borrar esta pregunta?')) return; try { await api(`/admin/nivelacion/${p.id}`, { metodo: 'DELETE' }); recargar(); } catch (e) { toast.error(mensajeDe(e)); } }}><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
                {editando === p.id && <EditorPerfil inicial={p} alGuardar={(q) => guardar(q, p.id)} alCancelar={() => setEditando(null)} />}
              </div>
            ))}
            {editando === 'nueva' && <EditorPerfil inicial={PERFIL_VACIA} alGuardar={(q) => guardar(q)} alCancelar={() => setEditando(null)} />}
          </div>
          {editando !== 'nueva' && <button className="btn-secundario" onClick={() => setEditando('nueva')}><Plus className="h-4 w-4" /> Agregar pregunta</button>}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Alumnos del curso
// ---------------------------------------------------------------------------

/** Achica la imagen en el navegador (hasta 1600 px de ancho, JPEG) antes de subirla. */
async function achicarImagen(archivo: File): Promise<{ tipo: 'image/jpeg'; base64: string }> {
  const bitmap = await createImageBitmap(archivo);
  const escala = Math.min(1, 1600 / bitmap.width);
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(bitmap.width * escala);
  lienzo.height = Math.round(bitmap.height * escala);
  const ctx = lienzo.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.drawImage(bitmap, 0, 0, lienzo.width, lienzo.height);
  let calidad = 0.86;
  let dataUrl = lienzo.toDataURL('image/jpeg', calidad);
  while (dataUrl.length > 1_500_000 && calidad > 0.4) { calidad -= 0.12; dataUrl = lienzo.toDataURL('image/jpeg', calidad); }
  return { tipo: 'image/jpeg', base64: dataUrl.split(',')[1] };
}

function SubirPortada({ url, alCambiar }: { url: string; alCambiar: (url: string) => void }) {
  const [subiendo, setSubiendo] = useState(false);
  async function elegir(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    if (!archivo.type.startsWith('image/')) { toast.error('Elegí una imagen (JPG, PNG o WebP).'); return; }
    setSubiendo(true);
    try {
      const r = await api<{ url: string }>('/admin/imagenes', { body: await achicarImagen(archivo) });
      alCambiar(r.url);
      toast.success('Portada subida. Guardá los cambios para que quede en el curso.');
    } catch (err) {
      toast.error(mensajeDe(err));
    } finally {
      setSubiendo(false);
    }
  }
  return (
    <div className="space-y-3">
      {url && <img src={url} alt="Portada del curso" className="aspect-video w-full max-w-md rounded-2xl border border-foreground/10 object-cover" />}
      <div className="flex flex-wrap items-center gap-2">
        <label className={cn('btn-secundario btn-chico cursor-pointer', subiendo && 'pointer-events-none opacity-60')}>
          {subiendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageUp className="h-4 w-4" />} {url ? 'Cambiar imagen' : 'Subir imagen'}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={elegir} />
        </label>
        {url && <button type="button" className="btn-fantasma btn-chico" onClick={() => alCambiar('')}>Quitar</button>}
      </div>
      <input className="campo" placeholder="o pegá un enlace https://…" value={url.startsWith('/api/imagenes/') ? '' : url} onChange={(e) => alCambiar(e.target.value)} />
    </div>
  );
}

const ORIGEN: Record<string, string> = { gratis: 'Gratis', stripe: 'Stripe', mercadopago: 'Mercado Pago', simulado: 'Prueba', admin: 'Alta manual', transferencia: 'Transferencia' };

function AlumnosCurso({ curso }: { curso: Curso }) {
  const { datos, error, cargando, recargar } = useDatos(() => api(`/admin/cursos/${curso.id}/alumnos`), [curso.id]);
  const [email, setEmail] = useState('');
  const [monto, setMonto] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const totalClases = curso.modulos.reduce((n, m) => n + m.clases.length, 0);

  async function inscribir(e: FormEvent) {
    e.preventDefault();
    const pesos = Number(monto.replace(/\D/g, ''));
    setOcupado(true);
    try {
      await api(`/admin/cursos/${curso.id}/inscribir`, { body: { email, ...(pesos > 0 ? { transferencia_ars: pesos } : {}) } });
      toast.success(pesos > 0 ? `${email} ya tiene acceso al curso. Quedó anotada la transferencia de $${pesos.toLocaleString('es-AR')}.` : `${email} ya tiene acceso al curso.`);
      setEmail('');
      setMonto('');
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
      <form onSubmit={inscribir} className="flex flex-col gap-3 rounded-3xl border border-foreground/10 bg-card p-6 shadow-soft sm:flex-row sm:items-end">
        <div className="flex-1">
          <Campo rotulo="Dar acceso sin pasar por el pago" ayuda="Para becas, invitados o pagos por transferencia. La persona ya tiene que tener cuenta.">
            <input className="campo" type="email" required placeholder="email@ejemplo.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Campo>
        </div>
        <div className="sm:w-52">
          <Campo rotulo="Pagó por transferencia" ayuda="Monto en pesos. Vacío si no pagó.">
            <input className="campo" inputMode="numeric" placeholder="80000" value={monto} onChange={(e) => setMonto(e.target.value)} />
          </Campo>
        </div>
        <button className="btn-primario shrink-0 sm:mb-5" disabled={ocupado}>{ocupado && <Loader2 className="h-4 w-4 animate-spin" />} Inscribir</button>
      </form>
      {cargando && <Cargando />}
      {error && <Aviso>{error}</Aviso>}
      {datos?.alumnos.length > 0 && (
        <div className="flex justify-end">
          <a href={`/api/admin/inscripciones/planilla?curso=${curso.id}`} className="btn-secundario btn-chico"><Download className="h-4 w-4" /> Descargar planilla</a>
        </div>
      )}
      {datos?.alumnos.length === 0 && <Vacio titulo="Este curso todavía no tiene alumnos" />}
      {datos?.alumnos.length > 0 && (
        <Tabla>
            <thead><tr><th>Alumno</th><th>WhatsApp</th><th>Ingresó por</th><th>Desde</th><th>Avance</th><th>Nota</th><th>Certificado</th><th></th></tr></thead>
            <tbody>
              {datos.alumnos.map((a: any) => (
                <tr key={a.inscripcion_id} className={a.estado === 'activa' ? '' : 'opacity-50'}>
                  <td><Persona nombre={a.nombre} apellido={a.apellido} email={a.email} /></td>
                  <td className="whitespace-nowrap">{a.whatsapp ? <a href={`https://wa.me/${a.whatsapp}`} target="_blank" rel="noopener noreferrer" className="font-bold text-emerald-700 hover:underline">+{a.whatsapp}</a> : <span className="text-muted-foreground">—</span>}</td>
                  <td><span className="flex flex-wrap gap-1"><span className="insignia bg-foreground/5">{ORIGEN[a.origen]}</span>{a.canal === 'ig' && <span className="insignia bg-fuchsia-100 text-fuchsia-900">Instagram</span>}</span></td>
                  <td className="whitespace-nowrap">{fechaCorta(a.created_at)}</td>
                  <td><span className="flex items-center gap-2.5"><Aro valor={totalClases ? (a.clases_vistas / totalClases) * 100 : 0} tam={38} grosor={4}><span className="text-[10px]">{a.clases_vistas}/{totalClases}</span></Aro></span></td>
                  <td className="font-bold">{a.mejor_nota ?? '—'}</td>
                  <td className="font-mono text-xs">{a.certificado ? <Link to={`/verificar/${a.certificado}`} className="hover:text-accent">{a.certificado}</Link> : '—'}</td>
                  <td className="text-right"><button className="btn-fantasma btn-chico" onClick={() => cambiarEstado(a)}>{a.estado === 'activa' ? 'Quitar acceso' : 'Devolver acceso'}</button></td>
                </tr>
              ))}
            </tbody>
        </Tabla>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

const PESTANAS = [{ id: 'datos', texto: 'Datos' }, { id: 'temario', texto: 'Temario' }, { id: 'examen', texto: 'Examen' }, { id: 'nivelacion', texto: 'Nivelación' }, { id: 'alumnos', texto: 'Alumnos' }, { id: 'avisos', texto: 'Avisos' }] as const;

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

  const totalClases = curso.modulos.reduce((n, m) => n + m.clases.length, 0);
  const publicado = curso.estado === 'publicado';

  return (
    <>
      {/* Cabecera oscura con el curso que se está editando */}
      <section className="relative -mt-24 overflow-hidden bg-navy-deep pb-20 pt-24 text-white">
        <FondoTecnico />
        <div className="container relative max-w-5xl py-8 md:py-10">
          <Link to="/admin" className="inline-flex animate-fade-in-up items-center gap-1.5 text-sm font-bold text-white/55 transition-colors hover:text-white"><ArrowLeft className="h-4 w-4" /> Administración</Link>
          <div className="mt-5 flex animate-fade-in-up flex-wrap items-center gap-2 retardo-1">
            <span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-widest', publicado ? 'bg-emerald-400 text-emerald-950' : 'bg-white/90 text-navy-deep')}>
              <span className={cn('h-1.5 w-1.5 rounded-full', publicado ? 'animate-pulse bg-emerald-900' : 'bg-navy-deep/40')} />
              {publicado ? 'Publicado' : 'Borrador'}
            </span>
            <span className="cristal rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-widest text-white/85">{precioTexto(curso) || 'Sin precio'}</span>
          </div>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <h1 className="max-w-3xl animate-fade-in-up text-3xl font-black leading-tight retardo-1 md:text-4xl">{curso.titulo}</h1>
            <div className="flex animate-fade-in-up gap-2 retardo-2">
              <Link to={`/cursos/${curso.slug}`} className="btn-cristal btn-chico"><ExternalLink className="h-3.5 w-3.5" /> Ver página</Link>
              <Link to={`/aprender/${curso.slug}`} className="btn-cristal btn-chico"><MonitorPlay className="h-3.5 w-3.5" /> Ver aula</Link>
            </div>
          </div>
        </div>
      </section>

      <PanelSubidas />
      <div className="container relative -mt-12 max-w-5xl space-y-7 pb-16">
        <Pestanas
          className="animate-fade-in-up rounded-2xl retardo-2 [&>div]:bg-card [&>div]:shadow-strong"
          opciones={[
            { id: 'datos', texto: 'Datos', icono: Settings2 },
            { id: 'temario', texto: 'Temario', icono: ListVideo, cuenta: totalClases },
            { id: 'examen', texto: 'Examen', icono: ClipboardCheck, cuenta: curso.preguntas.length },
            { id: 'nivelacion', texto: 'Nivelación', icono: Gauge },
            { id: 'alumnos', texto: 'Alumnos', icono: Users },
            { id: 'avisos', texto: 'Avisos', icono: Megaphone },
          ]}
          activa={pestana}
          alCambiar={setPestana}
        />
        <div key={pestana} className="animate-fade-in-up">
          {pestana === 'datos' && <Datos key={JSON.stringify([curso.estado, curso.preguntas.length])} curso={curso} alGuardar={recargar} />}
          {pestana === 'temario' && <Temario curso={curso} recargar={recargar} />}
          {pestana === 'examen' && <ExamenAdmin curso={curso} recargar={recargar} />}
          {pestana === 'nivelacion' && <NivelacionAdmin curso={curso} />}
          {pestana === 'alumnos' && <AlumnosCurso curso={curso} />}
          {pestana === 'avisos' && <AvisosCurso cursoId={curso.id} />}
        </div>
      </div>
    </>
  );
}

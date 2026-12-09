// El aula: video, material, tutor y temario con el avance del alumno.

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Award, Check, CheckCircle2, Download, Lock, Megaphone, Paperclip, ChevronRight, Circle, ClipboardCheck, Loader2, Search, Send, Sparkles, Trash2, Video, Keyboard, StickyNote } from 'lucide-react';
import { toast } from 'sonner';
import { api, ErrorApi, mensajeDe } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { Aviso, Cargando, Texto } from '@/components/ui';
import { cn, duracion, fechaCorta } from '@/lib/util';
import Reproductor from '@/components/Reproductor';
import VideoPropio, { type ControlVideo } from '@/components/VideoPropio';
import { tamano } from '@/lib/subidas';
import { Aro, FondoTecnico } from '@/components/efectos';
import { BotonAyuda, Estrellas, PedirWhatsapp } from '@/components/alumno';

/** El aula va en modo oscuro, como una sala de cine: el video es lo que importa. */
function Sala({ children }: { children: ReactNode }) {
  return (
    <div className="dark relative -mt-24 min-h-screen overflow-hidden bg-background pt-24 text-foreground">
      <FondoTecnico className="opacity-60" />
      <div className="relative">{children}</div>
    </div>
  );
}

interface Adjunto { id: string; nombre: string; bytes: number }
interface Capitulo { segundo: number; titulo: string }
interface Clase {
  id: string; titulo: string; youtube_id: string | null; video_id: string | null; adjuntos: Adjunto[]; duracion_min: number; material: string;
  resumen: string; completada: boolean; capitulos: Capitulo[]; subtitulos: boolean; liviano: boolean; posicion: number | null; preguntas: number;
}
interface Modulo { id: string; titulo: string; clases: Clase[]; bloqueado: boolean; disponible_desde: string | null }
interface AvisoCurso { id: string; titulo: string; texto: string; created_at: string }
interface PreguntaClase { id: string; texto: string; respuesta: string | null; autor: string; mia: boolean; created_at: string; respondida_at: string | null }

const reloj = (seg: number) => {
  const s = Math.floor(seg), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
};

function Preguntas({ claseId }: { claseId: string }) {
  const [lista, setLista] = useState<PreguntaClase[] | null>(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const cargar = useCallback(() => api<{ preguntas: PreguntaClase[] }>(`/clases/${claseId}/preguntas`).then((d) => setLista(d.preguntas)).catch(() => setLista([])), [claseId]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim() || enviando) return;
    setEnviando(true);
    try {
      await api(`/clases/${claseId}/preguntas`, { body: { texto: texto.trim() } });
      setTexto('');
      toast.success('Pregunta enviada. Te avisamos por mail cuando la respondan.');
      await cargar();
    } catch (err) {
      toast.error(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  }

  if (!lista) return <Cargando />;
  return (
    <div className="space-y-4">
      {lista.length === 0 && <p className="text-sm text-muted-foreground">Todavía nadie preguntó en esta clase. Si algo no te quedó claro, preguntá: la respuesta la ven todos los inscriptos.</p>}
      {lista.map((p) => (
        <div key={p.id} className="rounded-2xl border bg-white/[0.03] p-4">
          <p className="text-xs font-bold text-muted-foreground">{p.autor} · {fechaCorta(p.created_at)}</p>
          <Texto className="mt-1 text-sm">{p.texto}</Texto>
          {p.respuesta
            ? <div className="mt-3 border-l-2 border-accent pl-3"><p className="text-xs font-black uppercase tracking-widest text-accent">Respuesta del docente</p><Texto className="mt-1 text-sm">{p.respuesta}</Texto></div>
            : <p className="mt-2 text-xs font-semibold text-muted-foreground">Esperando respuesta</p>}
        </div>
      ))}
      <form onSubmit={enviar} className="space-y-2">
        <textarea className="campo min-h-24" placeholder="Escribí tu pregunta sobre esta clase…" value={texto} maxLength={2000} onChange={(e) => setTexto(e.target.value)} aria-label="Tu pregunta" />
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">La ven los demás inscriptos con tu nombre y la inicial del apellido.</p>
          <button className="btn-primario shrink-0" disabled={enviando || texto.trim().length < 8}>{enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Preguntar</button>
        </div>
      </form>
    </div>
  );
}

function Avisos({ slug }: { slug: string }) {
  const [avisos, setAvisos] = useState<AvisoCurso[]>([]);
  const [abierto, setAbierto] = useState(false);
  useEffect(() => { api<{ avisos: AvisoCurso[] }>(`/aprender/${slug}/avisos`).then((d) => setAvisos(d.avisos)).catch(() => {}); }, [slug]);
  if (!avisos.length) return null;
  const [ultimo, ...resto] = avisos;
  const nuevo = Date.now() - new Date(ultimo.created_at).getTime() < 14 * 86_400_000;
  return (
    <div className={cn('mb-5 rounded-2xl border bg-card p-5 shadow-medium', nuevo && 'border-accent/40')}>
      <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-accent"><Megaphone className="h-4 w-4" /> Aviso del curso · {fechaCorta(ultimo.created_at)}</p>
      <p className="mt-1 font-black">{ultimo.titulo}</p>
      <Texto className="mt-1 text-sm text-muted-foreground">{ultimo.texto}</Texto>
      {resto.length > 0 && (
        <>
          <button type="button" className="mt-3 text-xs font-bold text-accent hover:underline" onClick={() => setAbierto(!abierto)}>{abierto ? 'Ocultar avisos anteriores' : `Ver ${resto.length} ${resto.length === 1 ? 'aviso anterior' : 'avisos anteriores'}`}</button>
          {abierto && resto.map((a) => (
            <div key={a.id} className="mt-3 border-t pt-3">
              <p className="text-xs font-bold text-muted-foreground">{fechaCorta(a.created_at)}</p>
              <p className="font-bold">{a.titulo}</p>
              <Texto className="text-sm text-muted-foreground">{a.texto}</Texto>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
interface Apunte { id: string; segundo: number | null; texto: string; created_at: string }

/** Apuntes propios de la clase: se guardan con el minuto del video y llevan a ese momento. */
function Apuntes({ claseId, segundo, alIr }: { claseId: string; segundo: number; alIr: (s: number) => void }) {
  const [lista, setLista] = useState<Apunte[] | null>(null);
  const [texto, setTexto] = useState('');
  const [conMinuto, setConMinuto] = useState(true);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { api<{ apuntes: Apunte[] }>(`/clases/${claseId}/apuntes`).then((d) => setLista(d.apuntes)).catch(() => setLista([])); }, [claseId]);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim() || enviando) return;
    setEnviando(true);
    try {
      const d = await api<{ apunte: Apunte }>(`/clases/${claseId}/apuntes`, { body: { texto: texto.trim(), segundo: conMinuto && segundo > 0 ? segundo : null } });
      setLista((l) => [...(l ?? []), d.apunte].sort((a, b) => (a.segundo ?? 1e9) - (b.segundo ?? 1e9)));
      setTexto('');
    } catch (err) {
      toast.error(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  }

  async function borrar(a: Apunte) {
    setLista((l) => l?.filter((x) => x.id !== a.id) ?? null);
    await api(`/apuntes/${a.id}`, { metodo: 'DELETE' }).catch((err) => toast.error(mensajeDe(err)));
  }

  if (!lista) return <Cargando />;
  return (
    <div className="space-y-4">
      <form onSubmit={guardar} className="space-y-2">
        <textarea className="campo min-h-20" placeholder="Anotá algo de esta clase…" value={texto} maxLength={4000} onChange={(e) => setTexto(e.target.value)} aria-label="Apunte"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void guardar(e); }} />
        <div className="flex items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <input type="checkbox" checked={conMinuto} onChange={(e) => setConMinuto(e.target.checked)} /> Guardar en el minuto {reloj(segundo)}
          </label>
          <button className="btn-primario shrink-0" disabled={enviando || !texto.trim()}>{enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <StickyNote className="h-4 w-4" />} Guardar</button>
        </div>
      </form>
      {lista.length === 0
        ? <p className="text-sm text-muted-foreground">Tus apuntes son privados: solo los ves vos. Los que tienen minuto te llevan a ese momento del video.</p>
        : (
          <ul className="space-y-2">
            {lista.map((a) => (
              <li key={a.id} className="group flex gap-3 rounded-2xl border bg-white/[0.03] p-3">
                {a.segundo != null
                  ? <button type="button" onClick={() => alIr(a.segundo!)} className="h-fit shrink-0 rounded-lg bg-accent/15 px-2 py-0.5 font-mono text-xs font-bold text-accent hover:bg-accent/25">{reloj(a.segundo)}</button>
                  : <span className="h-fit shrink-0 rounded-lg bg-foreground/5 px-2 py-0.5 text-xs text-muted-foreground">nota</span>}
                <Texto className="min-w-0 flex-1 text-sm">{a.texto}</Texto>
                <button type="button" onClick={() => void borrar(a)} aria-label="Borrar apunte" className="h-fit shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-red-400 group-hover:opacity-100 focus:opacity-100"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

interface Resultado { clase_id: string; clase: string; segundo: number | null; texto: string }

/** Buscar en todo el curso: títulos, resúmenes, material y lo que se dice en cada video. */
function Buscar({ slug }: { slug: string }) {
  const [termino, setTermino] = useState('');
  const [resultados, setResultados] = useState<Resultado[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  useEffect(() => {
    const t = termino.trim();
    if (t.length < 3) { setResultados(null); return; }
    setBuscando(true);
    const espera = window.setTimeout(() => {
      api<{ resultados: Resultado[] }>(`/aprender/${slug}/buscar?q=${encodeURIComponent(t)}`)
        .then((d) => setResultados(d.resultados)).catch(() => setResultados([])).finally(() => setBuscando(false));
    }, 350);
    return () => window.clearTimeout(espera);
  }, [termino, slug]);

  return (
    <div className="cristal animate-fade-in-up rounded-3xl p-4">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input className="campo !pl-9" placeholder="Buscar en el curso…" value={termino} onChange={(e) => setTermino(e.target.value)} aria-label="Buscar en el curso" />
        {buscando && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
      </label>
      {resultados && (
        <div className="mt-3 max-h-80 space-y-1 overflow-y-auto">
          {resultados.length === 0 && !buscando && <p className="px-1 text-xs text-muted-foreground">No aparece «{termino.trim()}» en el curso.</p>}
          {resultados.map((r, i) => (
            <Link key={i} to={`/aprender/${slug}/clase/${r.clase_id}${r.segundo != null ? `?t=${r.segundo}` : ''}`} onClick={() => setTermino('')}
              className="block rounded-xl px-3 py-2 text-xs transition-colors hover:bg-white/[0.06]">
              <span className="flex items-baseline gap-2 font-bold">{r.segundo != null && <span className="font-mono text-accent">{reloj(r.segundo)}</span>}<span className="truncate">{r.clase}</span></span>
              <span className="mt-0.5 block text-muted-foreground">{r.texto}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** La opinión del alumno sobre el curso: se pide cuando ya cursó buena parte. */
function Opinar({ slug }: { slug: string }) {
  const [estrellas, setEstrellas] = useState(0);
  const [texto, setTexto] = useState('');
  const [guardada, setGuardada] = useState(false);
  const [editando, setEditando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    api<{ opinion: { estrellas: number; texto: string } | null }>(`/aprender/${slug}/opinion`)
      .then((d) => { if (d.opinion) { setEstrellas(d.opinion.estrellas); setTexto(d.opinion.texto); setGuardada(true); } }).catch(() => {});
  }, [slug]);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    try {
      await api(`/aprender/${slug}/opinion`, { metodo: 'PUT', body: { estrellas, texto: texto.trim() } });
      setGuardada(true);
      setEditando(false);
      toast.success('¡Gracias por tu opinión!');
    } catch (err) {
      toast.error(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  }

  if (guardada && !editando) {
    return (
      <div className="cristal animate-fade-in-up rounded-3xl p-5">
        <p className="text-[11px] font-black uppercase tracking-widest text-accent">Tu opinión</p>
        <div className="mt-2 flex items-center justify-between gap-2"><Estrellas valor={estrellas} /><button type="button" onClick={() => setEditando(true)} className="text-xs font-bold text-accent hover:underline">Cambiar</button></div>
        {texto && <p className="mt-2 line-clamp-3 text-xs text-muted-foreground">«{texto}»</p>}
      </div>
    );
  }
  return (
    <form onSubmit={guardar} className="cristal animate-fade-in-up space-y-3 rounded-3xl p-5">
      <p className="font-black leading-tight">¿Qué te está pareciendo el curso?</p>
      <Estrellas valor={estrellas} tam="h-6 w-6" alElegir={setEstrellas} />
      {estrellas > 0 && (
        <>
          <textarea className="campo min-h-20 text-sm" placeholder="Contá en dos líneas qué te sirvió (opcional). Se muestra con tu nombre y la inicial del apellido." value={texto} maxLength={1500} onChange={(e) => setTexto(e.target.value)} />
          <button className="btn-acento w-full" disabled={enviando}>{enviando && <Loader2 className="h-4 w-4 animate-spin" />} Enviar mi opinión</button>
        </>
      )}
    </form>
  );
}

interface DatosAula {
  curso: { id: string; slug: string; titulo: string; docente: string; requiere_examen: boolean; nota_minima: number; modulos: Modulo[]; modalidad: 'grabado' | 'en_vivo'; fechas_texto: string; enlace_vivo: string | null };
  examen: { intentos: number; mejor_nota: number | null; aprobado: boolean; nota_minima: number } | null;
  certificado: string | null;
}

function Tutor({ slug, claseId }: { slug: string; claseId: string }) {
  const [mensajes, setMensajes] = useState<Array<{ rol: 'user' | 'assistant'; contenido: string }>>([]);
  const [disponible, setDisponible] = useState<boolean | null>(null);
  const [restantes, setRestantes] = useState(0);
  const [texto, setTexto] = useState('');
  const [pensando, setPensando] = useState(false);
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api(`/aprender/${slug}/tutor`).then((d) => { setMensajes(d.mensajes); setDisponible(d.disponible); setRestantes(d.restantes); }).catch(() => setDisponible(false));
  }, [slug]);
  useEffect(() => { fin.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [mensajes, pensando]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const mensaje = texto.trim();
    if (!mensaje || pensando) return;
    setTexto('');
    setMensajes((m) => [...m, { rol: 'user', contenido: mensaje }]);
    setPensando(true);
    try {
      const d = await api(`/aprender/${slug}/tutor`, { body: { mensaje, clase_id: claseId } });
      setMensajes((m) => [...m, { rol: 'assistant', contenido: d.respuesta }]);
      setRestantes(d.restantes);
    } catch (err) {
      setMensajes((m) => m.slice(0, -1));
      setTexto(mensaje);
      toast.error(mensajeDe(err));
    } finally {
      setPensando(false);
    }
  }

  if (disponible === null) return <Cargando />;
  if (!disponible) return <Aviso tipo="info">El tutor con inteligencia artificial todavía no está habilitado en este entorno.</Aviso>;

  return (
    <div>
      <div className="max-h-[28rem] space-y-3 overflow-y-auto rounded-2xl border bg-white/[0.03] p-4">
        {mensajes.length === 0 && !pensando && (
          <p className="py-6 text-center text-sm text-muted-foreground">Preguntale al tutor lo que no te haya quedado claro de este curso. Responde con el material de las clases.</p>
        )}
        {mensajes.map((m, i) => (
          <div key={i} className={cn('flex', m.rol === 'user' ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[85%] animate-fade-in-up rounded-2xl px-4 py-3 text-sm', m.rol === 'user' ? 'rounded-br-md bg-accent text-accent-foreground' : 'rounded-bl-md border bg-card')}>
              <Texto>{m.contenido}</Texto>
            </div>
          </div>
        ))}
        {pensando && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> El tutor está escribiendo…</div>}
        <div ref={fin} />
      </div>
      <form onSubmit={enviar} className="mt-3 flex gap-2">
        <input className="campo" placeholder="Escribí tu pregunta…" value={texto} maxLength={2000} onChange={(e) => setTexto(e.target.value)} disabled={pensando || restantes === 0} aria-label="Pregunta para el tutor" />
        <button className="btn-primario shrink-0" disabled={pensando || !texto.trim() || restantes === 0} aria-label="Enviar"><Send className="h-4 w-4" /></button>
      </form>
      <p className="mt-2 text-xs text-muted-foreground">
        {restantes === 0 ? 'Llegaste al tope de consultas de hoy. Mañana podés seguir.' : `Te quedan ${restantes} consultas hoy.`} El tutor explica el contenido del curso; no reemplaza una consulta profesional sobre tu caso.
      </p>
    </div>
  );
}

function ProximaClase({ titulo, cuenta, alVer, alCancelar }: { titulo: string; cuenta: number; alVer: () => void; alCancelar: () => void }) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-black/80 p-6 text-center text-white animate-fade-in">
      <p className="text-xs font-black uppercase tracking-widest text-accent-claro">Próxima clase en {cuenta}</p>
      <p className="max-w-md text-xl font-black leading-tight">{titulo}</p>
      <div className="flex gap-2">
        <button type="button" onClick={alVer} className="btn-acento">Ver ahora <ChevronRight className="h-4 w-4" /></button>
        <button type="button" onClick={alCancelar} className="btn border border-white/30 text-white hover:bg-white/10">Cancelar</button>
      </div>
    </div>
  );
}

export default function Aula() {
  const { slug = '', claseId } = useParams();
  const { capacidades, usuario } = useSesion();
  const navegar = useNavigate();
  const [datos, setDatos] = useState<DatosAula | null>(null);
  const [error, setError] = useState<ErrorApi | Error | null>(null);
  const [pestana, setPestana] = useState<'resumen' | 'material' | 'apuntes' | 'preguntas' | 'tutor'>('resumen');
  const [params] = useSearchParams();
  const desde = params.get('t') != null ? Number(params.get('t')) : null;
  /** Segundos que faltan para pasar sola a la próxima clase (null: no hay cuenta regresiva). */
  const [cuenta, setCuenta] = useState<number | null>(null);
  const reproductor = useRef<ControlVideo>(null);
  const [segundo, setSegundo] = useState(0);
  const [marcando, setMarcando] = useState(false);

  useEffect(() => {
    let vigente = true;
    setDatos(null);
    setError(null);
    api<DatosAula>(`/aprender/${slug}`).then((d) => { if (vigente) setDatos(d); }).catch((e) => { if (vigente) setError(e); });
    return () => { vigente = false; };
  }, [slug]);

  const clases = useMemo(() => datos?.curso.modulos.flatMap((m) => m.clases) ?? [], [datos]);
  const bloqueadas = useMemo(() => new Set(datos?.curso.modulos.filter((m) => m.bloqueado).flatMap((m) => m.clases.map((c) => c.id)) ?? []), [datos]);
  const actual = clases.find((c) => c.id === claseId) ?? clases.find((c) => !c.completada && !bloqueadas.has(c.id)) ?? clases[0];
  const moduloActual = datos?.curso.modulos.find((m) => m.clases.some((c) => c.id === actual?.id));
  const indice = actual ? clases.indexOf(actual) : -1;
  const siguiente = indice >= 0 ? clases[indice + 1] : undefined;
  const vistas = clases.filter((c) => c.completada).length;
  const todoVisto = clases.length > 0 && vistas === clases.length;

  const marcar = useCallback(async (clase: Clase, completada: boolean) => {
    if (clase.completada === completada) return;
    setMarcando(true);
    try {
      const d = await api(`/clases/${clase.id}/completar`, { body: { completada } });
      setDatos((previo) => previo && {
        ...previo,
        certificado: d.certificado ?? previo.certificado,
        curso: { ...previo.curso, modulos: previo.curso.modulos.map((m) => ({ ...m, clases: m.clases.map((c) => (c.id === clase.id ? { ...c, completada } : c)) })) },
      });
      if (d.certificado) toast.success('¡Completaste el curso! Tu certificado ya está disponible.');
    } catch (e) {
      toast.error(mensajeDe(e));
    } finally {
      setMarcando(false);
    }
  }, []);

  // Sin clase en la dirección se fija la que corresponde: si no, al marcarla vista saltaría sola a la siguiente.
  useEffect(() => { if (!claseId && actual) navegar(`/aprender/${slug}/clase/${actual.id}`, { replace: true }); }, [claseId, actual?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al terminar un video, pasa sola a la próxima clase en 5 segundos (se puede cancelar).
  useEffect(() => { setCuenta(null); }, [actual?.id]);
  useEffect(() => {
    if (cuenta == null) return;
    if (cuenta <= 0) { setCuenta(null); if (siguiente) navegar(`/aprender/${slug}/clase/${siguiente.id}`); return; }
    const t = window.setTimeout(() => setCuenta((n) => (n == null ? null : n - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cuenta, siguiente, slug, navegar]);

  // Si la clase no tiene resumen, se abre directamente en el material.
  useEffect(() => { if (actual) setPestana(actual.resumen ? 'resumen' : 'material'); }, [actual?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) {
    if (error instanceof ErrorApi && error.codigo === 'sin_inscripcion') return <Navigate to={`/cursos/${slug}`} replace />;
    return <Sala><div className="container py-12"><Aviso>{error.message}</Aviso></div></Sala>;
  }
  if (!datos) return <Sala><Cargando /></Sala>;
  if (!actual) return <Sala><div className="container py-12"><Aviso tipo="info">Este curso todavía no tiene clases cargadas.</Aviso></div></Sala>;

  const { curso, examen, certificado } = datos;
  const pestanas = [
    ...(actual.resumen ? [{ id: 'resumen' as const, texto: 'Resumen' }] : []),
    { id: 'material' as const, texto: actual.adjuntos.length ? `Material (${actual.adjuntos.length})` : 'Material' },
    { id: 'apuntes' as const, texto: 'Mis apuntes' },
    { id: 'preguntas' as const, texto: actual.preguntas ? `Preguntas (${actual.preguntas})` : 'Preguntas' },
    ...(capacidades.ia ? [{ id: 'tutor' as const, texto: 'Tutor' }] : []),
  ];

  const proximaDisponible = siguiente && !bloqueadas.has(siguiente.id) ? siguiente : undefined;
  const alTerminarVideo = () => { if (proximaDisponible) setCuenta(5); };
  const faltan = clases.filter((c) => !c.completada);
  const minutosFaltan = faltan.reduce((n, c) => n + c.duracion_min, 0);

  return (
    <Sala>
    <BotonAyuda curso={curso.titulo} />
    <div className="container grid gap-8 py-8 lg:grid-cols-[1fr_23rem]">
      <div className="min-w-0">
        <p className="mb-4 text-sm font-semibold text-muted-foreground"><Link to="/mis-cursos" className="transition-colors hover:text-foreground">Mis cursos</Link> <ChevronRight className="inline h-3.5 w-3.5" /> {curso.titulo}</p>

        {curso.modalidad === 'en_vivo' && (
          <div className="mb-5 flex flex-col gap-4 rounded-2xl border border-accent/30 bg-card p-5 shadow-medium sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-accent"><Video className="h-4 w-4" /> Curso en vivo por Zoom</p>
              <p className="mt-1 text-lg font-black leading-tight">{curso.fechas_texto || 'Fechas a confirmar'}</p>
              {!curso.enlace_vivo && <p className="mt-1 text-sm font-medium text-muted-foreground">El enlace para entrar aparece acá y te llega por mail antes del encuentro.</p>}
            </div>
            {curso.enlace_vivo && (
              <a href={curso.enlace_vivo} target="_blank" rel="noopener noreferrer" className="btn-acento shrink-0"><Video className="h-4 w-4" /> Entrar a Zoom</a>
            )}
          </div>
        )}

        {curso.modalidad === 'en_vivo' && <PedirWhatsapp />}

        <Avisos slug={slug} />

        {moduloActual?.bloqueado
          ? <div className="flex aspect-video flex-col items-center justify-center gap-2 rounded-2xl bg-navy-deep px-6 text-center text-white/80"><Lock className="h-7 w-7 text-accent" /><p className="font-bold">Este módulo se habilita el {fechaCorta(moduloActual.disponible_desde!)}.</p><p className="text-sm text-white/60">Te avisamos cuando esté disponible.</p></div>
          : actual.video_id
          ? <div key={actual.id} className="relative animate-scale-in overflow-hidden rounded-2xl shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] ring-1 ring-white/10">
              <VideoPropio ref={reproductor} videoId={actual.video_id} claseId={actual.id} titulo={actual.titulo} subtitulos={actual.subtitulos} liviano={actual.liviano}
                marca={usuario?.email ?? ''} posicionInicial={actual.posicion} desde={desde} alAvanzar={setSegundo} alCompletar={() => void marcar(actual, true)} alTerminar={alTerminarVideo} />
              {cuenta != null && proximaDisponible && <ProximaClase titulo={proximaDisponible.titulo} cuenta={cuenta} alVer={() => setCuenta(0)} alCancelar={() => setCuenta(null)} />}
            </div>
          : actual.youtube_id
          ? <div key={actual.id} className="relative animate-scale-in overflow-hidden rounded-2xl shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] ring-1 ring-white/10">
              <Reproductor youtubeId={actual.youtube_id} titulo={actual.titulo} alTerminar={() => { void marcar(actual, true); alTerminarVideo(); }} />
              {cuenta != null && proximaDisponible && <ProximaClase titulo={proximaDisponible.titulo} cuenta={cuenta} alVer={() => setCuenta(0)} alCancelar={() => setCuenta(null)} />}
            </div>
          : <div className="flex aspect-video items-center justify-center rounded-lg bg-navy-deep px-6 text-center text-sm text-white/70">{curso.modalidad === 'en_vivo' ? 'Esta clase se dicta en vivo por Zoom. Si se graba, el video aparece acá después.' : 'El video de esta clase todavía no está disponible.'}</div>}

        <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-black leading-tight sm:text-3xl">{actual.titulo}</h1>
            <p className="mt-1 text-sm text-muted-foreground">Clase {indice + 1} de {clases.length}{actual.duracion_min ? ` · ${duracion(actual.duracion_min)}` : ''}</p>
            {actual.video_id && !moduloActual?.bloqueado && (
              <p className="mt-1 hidden items-center gap-1.5 text-xs text-muted-foreground/70 md:flex" title="Atajos del video">
                <Keyboard className="h-3.5 w-3.5" /> Espacio pausa · ← → 10 s · F pantalla completa{actual.subtitulos ? ' · C subtítulos' : ''} · &lt; &gt; velocidad
              </p>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              onClick={() => void marcar(actual, !actual.completada)}
              disabled={marcando || (actual.completada && !!certificado)}
              className={actual.completada ? 'btn border-2 border-exito/40 bg-exito/10 text-exito' : 'btn-secundario'}
            >
              {actual.completada ? <><Check className="h-4 w-4" /> Vista</> : 'Marcar como vista'}
            </button>
            {siguiente && (
              <button onClick={() => { void marcar(actual, true); navegar(`/aprender/${slug}/clase/${siguiente.id}`); }} className="btn-acento group">
                Siguiente <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {actual.video_id && actual.capitulos.length > 0 && !moduloActual?.bloqueado && (
          <div className="mt-5 rounded-2xl border bg-white/[0.03] p-2">
            <p className="px-3 pb-1 pt-2 text-[11px] font-black uppercase tracking-widest text-muted-foreground">Capítulos</p>
            <ol className="grid gap-0.5 sm:grid-cols-2">
              {actual.capitulos.map((c, i) => {
                const enCurso = segundo >= c.segundo && (i + 1 >= actual.capitulos.length || segundo < actual.capitulos[i + 1].segundo);
                return (
                  <li key={c.segundo}>
                    <button type="button" onClick={() => reproductor.current?.ir(c.segundo)}
                      className={cn('flex w-full items-baseline gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-white/[0.06]', enCurso && 'bg-accent/15 font-bold')}>
                      <span className="w-12 shrink-0 font-mono text-xs text-accent">{reloj(c.segundo)}</span>
                      <span>{c.titulo}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        <div className="mt-6 flex gap-1 overflow-x-auto border-b" role="tablist">
          {pestanas.map((p) => (
            <button key={p.id} role="tab" aria-selected={pestana === p.id} onClick={() => setPestana(p.id)}
              className={cn('-mb-px flex items-center gap-1.5 border-b-2 px-4 py-3 text-sm font-bold transition-colors duration-300', pestana === p.id ? 'border-accent text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
              {p.id === 'tutor' && <Sparkles className="h-3.5 w-3.5" />} {p.texto}
            </button>
          ))}
        </div>
        <div key={actual.id + pestana} className="animate-fade-in py-6">
          {pestana === 'resumen' && actual.resumen && <Texto className="text-sm">{actual.resumen}</Texto>}
          {pestana === 'material' && (
            <div className="space-y-5">
              {actual.adjuntos.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {actual.adjuntos.map((a) => (
                    <a key={a.id} href={`/api/archivos/${a.id}`} className="group flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm transition-colors hover:border-accent/50">
                      <Paperclip className="h-4 w-4 shrink-0 text-accent" />
                      <span className="min-w-0 flex-1"><span className="block truncate font-bold">{a.nombre}</span><span className="text-xs text-muted-foreground">{tamano(a.bytes)}</span></span>
                      <Download className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-accent" />
                    </a>
                  ))}
                </div>
              )}
              {actual.material ? <Texto className="text-sm">{actual.material}</Texto> : !actual.adjuntos.length && <p className="text-sm text-muted-foreground">Esta clase no tiene material adicional.</p>}
            </div>
          )}
          {pestana === 'apuntes' && <Apuntes claseId={actual.id} segundo={Math.floor(segundo)} alIr={(s) => reproductor.current?.ir(s)} />}
          {pestana === 'preguntas' && (moduloActual?.bloqueado ? <p className="text-sm text-muted-foreground">Las preguntas se abren cuando se habilite el módulo.</p> : <Preguntas claseId={actual.id} />)}
          {pestana === 'tutor' && <Tutor slug={slug} claseId={actual.id} />}
        </div>
      </div>

      <aside className="space-y-4">
        <div className="cristal animate-fade-in-up rounded-3xl p-5">
          <div className="flex items-center gap-4">
            <Aro valor={clases.length ? (vistas / clases.length) * 100 : 0} tam={64} grosor={6} />
            <div>
              <p className="text-[11px] font-black uppercase tracking-widest text-accent">Tu avance</p>
              <p className="text-lg font-black leading-tight">{vistas} de {clases.length} clases</p>
              {faltan.length > 0 && (
                <p className="text-xs font-semibold text-muted-foreground">
                  {faltan.length === 1 ? 'Te falta 1 clase' : `Te faltan ${faltan.length} clases`}{minutosFaltan > 0 ? ` · ${duracion(minutosFaltan)}` : ''}
                </p>
              )}
            </div>
          </div>

          {certificado ? (
            <a href={`/api/certificados/${certificado}/pdf`} target="_blank" rel="noopener noreferrer" className="btn-acento mt-5 w-full"><Award className="h-4 w-4" /> Ver mi certificado</a>
          ) : curso.requiere_examen ? (
            <div className="mt-5">
              <Link to={`/aprender/${slug}/examen`} aria-disabled={!todoVisto} onClick={(e) => { if (!todoVisto) e.preventDefault(); }}
                className={cn('btn-acento w-full', !todoVisto && 'cursor-not-allowed opacity-40 saturate-0')}>
                <ClipboardCheck className="h-4 w-4" /> Rendir el examen final
              </Link>
              <p className="mt-2 text-xs text-muted-foreground">
                {todoVisto
                  ? `Se aprueba con ${curso.nota_minima}/100.${examen?.mejor_nota != null ? ` Tu mejor nota hasta ahora: ${examen.mejor_nota}.` : ''}`
                  : 'Se habilita cuando completes todas las clases. Al aprobarlo recibís el certificado.'}
              </p>
            </div>
          ) : (
            <p className="mt-3 text-xs text-muted-foreground">Al completar todas las clases recibís tu certificado.</p>
          )}
        </div>

        {(certificado || vistas >= Math.max(1, Math.ceil(clases.length / 2))) && <Opinar slug={slug} />}

        {curso.modalidad === 'grabado' && <Buscar slug={slug} />}

        <nav className="cristal animate-fade-in-up overflow-hidden rounded-3xl retardo-1" aria-label="Temario">
          {curso.modulos.filter((m) => m.clases.length).map((m) => (
            <div key={m.id}>
              <h2 className="flex items-center justify-between gap-2 border-b bg-white/[0.04] px-5 py-3 text-[11px] font-black uppercase tracking-widest text-muted-foreground">
                <span>{m.titulo}</span>
                {m.bloqueado && m.disponible_desde && <span className="flex shrink-0 items-center gap-1 normal-case tracking-normal"><Lock className="h-3 w-3" /> {fechaCorta(m.disponible_desde)}</span>}
              </h2>
              <ul>
                {m.clases.map((cl) => (
                  <li key={cl.id}>
                    <Link to={`/aprender/${slug}/clase/${cl.id}`} aria-current={cl.id === actual.id ? 'true' : undefined}
                      className={cn('relative flex items-start gap-3 border-b px-5 py-3.5 text-sm font-medium transition-colors duration-300 hover:bg-white/[0.06]', cl.id === actual.id && 'bg-accent/15 font-bold before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-accent')}>
                      {m.bloqueado ? <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/50" /> : cl.completada ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-exito" />
                        : cl.posicion ? <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full border-2 border-accent/60 bg-[conic-gradient(hsl(var(--accent))_var(--p),transparent_0)]" style={{ '--p': `${Math.min(100, Math.round(((cl.posicion ?? 0) / Math.max(1, cl.duracion_min * 60)) * 100))}%` } as React.CSSProperties} />
                        : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/50" />}
                      <span className="flex-1">{cl.titulo}</span>
                      {cl.duracion_min > 0 && <span className="shrink-0 text-xs font-normal text-muted-foreground">{duracion(cl.duracion_min)}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
    </div>
    </Sala>
  );
}

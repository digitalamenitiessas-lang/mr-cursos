// Aula de los cursos en vivo: el próximo encuentro con su Zoom, una tarjeta por encuentro (temas, material,
// grabación con marcadores), el avance por asistencia, la nivelación y «Mis aportes».

import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Award, CalendarPlus, CheckCircle2, ChevronRight, ClipboardCheck, Download, Gauge, ListChecks, Lock, MessageSquareText, Paperclip, PlayCircle, QrCode, Radio, Video } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { Texto } from '@/components/ui';
import { Aro } from '@/components/efectos';
import { cn } from '@/lib/util';
import { tamano } from '@/lib/subidas';
import { ElegirIA, ListaPasos, PasoAhora, type Paso } from '@/components/pasos';
import { CajaHerramientas, ContextoCurso } from '@/components/caja';

export interface ClaseVivo {
  id: string; titulo: string; video_id: string | null; youtube_id: string | null; completada: boolean; vista_previa: boolean;
  material: string; adjuntos: { id: string; nombre: string; bytes: number }[]; capitulos: { segundo: number; titulo: string }[]; duracion_min: number;
}
export interface EncuentroVivo {
  id: string; titulo: string; inicio: string | null; fin: string | null; temas: string; bloqueado: boolean; disponible_desde: string | null; clases: ClaseVivo[];
}
export interface Escalon { titulo: string; detalle: string; paso_id: string | null; encuentro: number | null }
export interface DatosVivo {
  curso: { slug: string; titulo: string; fechas_texto: string; enlace_vivo: string | null; requiere_examen: boolean; nota_minima: number; escalera?: Escalon[]; modulos: EncuentroVivo[] };
  certificado: string | null;
  examen: { mejor_nota: number | null } | null;
  asistencias: string[];
  nivelacion: { preguntas: number; respondido: boolean; hasta: string | null } | null;
}

const ZONA = 'America/Argentina/Buenos_Aires';
const ANTES_MIN = 15;

export const tieneVideo = (c: ClaseVivo) => Boolean(c.video_id || c.youtube_id);

/** Asistió, o vio entera la grabación (la presentación de muestra no cuenta). */
export function cumplido(e: EncuentroVivo, asistencias: string[]) {
  if (asistencias.includes(e.id)) return 'asistio' as const;
  if (e.clases.some((c) => c.completada && !c.vista_previa && tieneVideo(c))) return 'grabacion' as const;
  return null;
}

type Estado = 'sin_fecha' | 'proximo' | 'por_empezar' | 'en_vivo' | 'terminado';

function estadoDe(e: EncuentroVivo, ahora: number): Estado {
  if (!e.inicio) return 'sin_fecha';
  const inicio = new Date(e.inicio).getTime();
  const fin = e.fin ? new Date(e.fin).getTime() : inicio + 2.5 * 3600_000;
  if (ahora >= fin) return 'terminado';
  if (ahora >= inicio) return 'en_vivo';
  if (ahora >= inicio - ANTES_MIN * 60_000) return 'por_empezar';
  return 'proximo';
}

const dia = (iso: string) => {
  const t = new Date(iso).toLocaleDateString('es-AR', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-AR', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false });
export const horario = (e: { inicio: string | null; fin: string | null }) =>
  e.inicio ? `${dia(e.inicio)} · ${hora(e.inicio)}${e.fin ? ` a ${hora(e.fin)}` : ''} h` : 'Fecha a confirmar';

function faltan(ms: number) {
  const min = Math.ceil(ms / 60_000);
  if (min < 60) return `Empieza en ${min} ${min === 1 ? 'minuto' : 'minutos'}`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Empieza en ${h} h ${min % 60} min`;
  const d = Math.round(h / 24);
  return d === 1 ? 'Empieza mañana' : `Faltan ${d} días`;
}

function useAhora(cadaMs = 30_000) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setAhora(Date.now()), cadaMs); return () => window.clearInterval(t); }, [cadaMs]);
  return ahora;
}

const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function Calendario({ e, curso }: { e: EncuentroVivo; curso: DatosVivo['curso'] }) {
  if (!e.inicio) return null;
  const fin = e.fin ?? new Date(new Date(e.inicio).getTime() + 2.5 * 3600_000).toISOString();
  const titulo = `${curso.titulo} · ${e.titulo}`;
  const aula = `${window.location.origin}/aprender/${curso.slug}`;
  const google = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(titulo)}&dates=${utc(e.inicio)}/${utc(fin)}&details=${encodeURIComponent(`Entrás a Zoom desde el aula: ${aula}`)}`;
  function ics() {
    const texto = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cursos Marco Rossi//ES', 'BEGIN:VEVENT', `UID:${e.id}@cursos.marcorossi.com.ar`,
      `DTSTAMP:${utc(new Date().toISOString())}`, `DTSTART:${utc(e.inicio!)}`, `DTEND:${utc(fin)}`, `SUMMARY:${titulo.replace(/[,;]/g, ' ')}`,
      `DESCRIPTION:Entrás a Zoom desde el aula: ${aula}`, `URL:${aula}`,
      'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', 'DESCRIPTION:Empieza el encuentro', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([texto], { type: 'text/calendar' }));
    a.download = 'encuentro.ics';
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold">
      <CalendarPlus className="h-3.5 w-3.5 text-accent" />
      <a href={google} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">Agregar a Google Calendar</a>
      <button type="button" onClick={ics} className="text-accent hover:underline">Descargar para otro calendario</button>
    </div>
  );
}

/** Arriba de todo: el próximo encuentro, cuánto falta y el botón de Zoom (se habilita 15 minutos antes). */
function ProximoEncuentro({ datos }: { datos: DatosVivo }) {
  const ahora = useAhora();
  const { curso } = datos;
  const conFecha = curso.modulos.filter((m) => m.inicio);
  const proximo = conFecha.find((m) => estadoDe(m, ahora) !== 'terminado');

  if (!conFecha.length) {
    return (
      <div className="mb-5 flex flex-col gap-4 rounded-2xl border border-accent/30 bg-card p-5 shadow-medium sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-accent"><Video className="h-4 w-4" /> Curso en vivo por Zoom</p>
          <p className="mt-1 text-lg font-black leading-tight">{curso.fechas_texto || 'Fechas a confirmar'}</p>
          {!curso.enlace_vivo && <p className="mt-1 text-sm font-medium text-muted-foreground">El enlace para entrar aparece acá y te llega por mail antes del encuentro.</p>}
        </div>
        {curso.enlace_vivo && <a href={curso.enlace_vivo} target="_blank" rel="noopener noreferrer" className="btn-acento shrink-0"><Video className="h-4 w-4" /> Entrar a Zoom</a>}
      </div>
    );
  }
  if (!proximo) {
    return (
      <div className="mb-5 rounded-2xl border border-white/10 bg-card p-5 shadow-medium">
        <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-accent"><CheckCircle2 className="h-4 w-4" /> El curso terminó</p>
        <p className="mt-1 text-lg font-black leading-tight">Gracias por participar.</p>
        <p className="mt-1 text-sm text-muted-foreground">Las grabaciones y el material quedan en cada encuentro, acá abajo.</p>
      </div>
    );
  }
  const estado = estadoDe(proximo, ahora);
  const habilitado = estado === 'en_vivo' || estado === 'por_empezar';
  return (
    <div className={cn('relative mb-5 overflow-hidden rounded-2xl border p-5 shadow-medium sm:p-6', estado === 'en_vivo' ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-accent/30 bg-card')}>
      <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-accent">
        {estado === 'en_vivo'
          ? <><span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" /></span> <span className="text-emerald-300">En vivo ahora</span></>
          : <><Video className="h-4 w-4" /> Próximo encuentro</>}
      </p>
      <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xl font-black leading-tight sm:text-2xl">{proximo.titulo}</p>
          <p className="mt-1 font-bold text-foreground/85">{horario(proximo)}</p>
          {estado !== 'en_vivo' && <p className="mt-1 text-sm font-semibold text-accent">{faltan(new Date(proximo.inicio!).getTime() - ahora)}</p>}
        </div>
        <div className="shrink-0 sm:text-right">
          {curso.enlace_vivo && habilitado
            ? <a href={curso.enlace_vivo} target="_blank" rel="noopener noreferrer" className="btn-acento"><Video className="h-4 w-4" /> Entrar a Zoom</a>
            : <span className="btn cursor-not-allowed border border-white/15 text-foreground/50" aria-disabled="true"><Video className="h-4 w-4" /> Entrar a Zoom</span>}
          <p className="mt-1.5 text-xs text-muted-foreground">
            {curso.enlace_vivo ? (habilitado ? 'Entrá con tu nombre y apellido.' : `El botón se habilita ${ANTES_MIN} minutos antes.`) : 'El enlace aparece acá y te llega por mail antes del encuentro.'}
          </p>
        </div>
      </div>
      <div className="mt-4 border-t border-white/10 pt-3"><Calendario e={proximo} curso={curso} /></div>
    </div>
  );
}

interface PasosAula { pasos: Paso[]; actuales: Record<string, string>; hechos: Set<string>; marcar: (pasoId: string, hecho: boolean) => Promise<void> }

function Encuentro({ e, n, datos, pasos: todos }: { e: EncuentroVivo; n: number; datos: DatosVivo; pasos: PasosAula }) {
  const pasos = todos.pasos.filter((p) => p.modulo_id === e.id);
  const actual = todos.actuales[e.id] ?? null;
  const hechos = pasos.filter((p) => todos.hechos.has(p.id)).length;
  const ahora = useAhora();
  const estado = estadoDe(e, ahora);
  const hecho = cumplido(e, datos.asistencias);
  const videos = e.clases.filter(tieneVideo);
  const sinContenido = e.clases.filter((c) => !tieneVideo(c));
  const temas = e.temas.trim() ? e.temas.split('\n').map((t) => t.replace(/^[-•·*]\s*/, '').trim()).filter(Boolean) : sinContenido.map((c) => c.titulo);
  const adjuntos = e.clases.flatMap((c) => c.adjuntos);
  const materiales = sinContenido.filter((c) => c.material.trim());
  const lateral = e.bloqueado || videos.length > 0 || adjuntos.length > 0 || estado === 'terminado';
  const pildora: Record<Estado, [string, string]> = {
    sin_fecha: ['Fecha a confirmar', 'bg-white/10 text-foreground/70'],
    proximo: ['Próximo', 'bg-accent/15 text-accent'],
    por_empezar: ['Por empezar', 'bg-amber-400/15 text-amber-200'],
    en_vivo: ['En vivo ahora', 'bg-emerald-400/20 text-emerald-300'],
    terminado: ['Terminado', 'bg-white/10 text-foreground/60'],
  };

  return (
    <section className="cristal animate-fade-in-up overflow-hidden rounded-3xl">
      <header className="flex flex-wrap items-start gap-4 border-b border-white/10 bg-white/[0.03] px-5 py-4 sm:px-6">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent text-sm font-black text-white">{String(n).padStart(2, '0')}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-black leading-tight">{e.titulo}</h2>
          <p className="mt-0.5 text-sm font-semibold text-muted-foreground">{horario(e)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hecho && <span className="insignia bg-emerald-400/15 text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" /> {hecho === 'asistio' ? 'Asististe' : 'Viste la grabación'}</span>}
          <span className={cn('insignia', pildora[estado][1])}>{pildora[estado][0]}</span>
        </div>
      </header>

      <div className={cn('grid gap-6 px-5 py-5 sm:px-6', lateral && 'md:grid-cols-[1fr_17rem]')}>
        <div>
          {temas.length > 0 && (
            <>
              <p className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">{estado === 'terminado' ? 'Qué vimos' : 'Qué vamos a ver'}</p>
              <ul className="mt-2 space-y-1.5">
                {temas.map((t) => <li key={t} className="flex gap-2.5 text-sm leading-snug"><ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-accent" /><span>{t}</span></li>)}
              </ul>
            </>
          )}
          {materiales.map((c) => <Texto key={c.id} className="mt-4 text-sm">{c.material}</Texto>)}
        </div>

        {lateral && <div className="space-y-4">
          {e.bloqueado && e.disponible_desde && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Lock className="h-4 w-4" /> El contenido se habilita el {new Date(e.disponible_desde).toLocaleDateString('es-AR', { timeZone: ZONA, day: 'numeric', month: 'long' })}.</p>
          )}
          {videos.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">Videos</p>
              {videos.map((c) => (
                <Link key={c.id} to={`/aprender/${datos.curso.slug}/clase/${c.id}`} className="group flex items-center gap-3 rounded-xl border border-white/10 bg-card px-3.5 py-3 text-sm transition-colors hover:border-accent/50">
                  <PlayCircle className="h-5 w-5 shrink-0 text-accent" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold leading-tight">{c.titulo}</span>
                    <span className="text-xs text-muted-foreground">{c.vista_previa ? 'Para ver antes' : c.capitulos.length ? `Grabación · ${c.capitulos.length} marcadores` : 'Grabación'}</span>
                  </span>
                  {c.completada && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />}
                </Link>
              ))}
            </div>
          )}
          {!videos.some((c) => !c.vista_previa) && estado === 'terminado' && <p className="text-xs text-muted-foreground">La grabación aparece acá cuando esté lista.</p>}
          {adjuntos.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">Material</p>
              {adjuntos.map((a) => (
                <a key={a.id} href={`/api/archivos/${a.id}`} className="group flex items-center gap-3 rounded-xl border border-white/10 bg-card px-3.5 py-2.5 text-sm transition-colors hover:border-accent/50">
                  <Paperclip className="h-4 w-4 shrink-0 text-accent" />
                  <span className="min-w-0 flex-1"><span className="block truncate font-bold">{a.nombre}</span><span className="text-xs text-muted-foreground">{tamano(a.bytes)}</span></span>
                  <Download className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-accent" />
                </a>
              ))}
            </div>
          )}
        </div>}
      </div>

      {pasos.length > 0 && (
        <div className="border-t border-white/10 px-5 py-5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-muted-foreground">
              <ListChecks className="h-4 w-4 text-accent" /> Paso a paso · {hechos} de {pasos.length} hechos
            </p>
            <ElegirIA />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Cada botón copia el pedido y abre tu IA: solo tenés que pegarlo. Marcá «Lo hice» al terminar cada paso.</p>
          <ListaPasos pasos={pasos} actual={actual} abrirActual={false} hechos={todos.hechos} alMarcar={todos.marcar} className="mt-3" />
        </div>
      )}
    </section>
  );
}

/** Los pasos de todos los encuentros. Mientras hay uno en vivo, se actualiza solo para resaltar el paso del docente. */
function usePasos(slug: string, enClase: boolean): PasosAula {
  const [datos, setDatos] = useState<{ pasos: Paso[]; actuales: Record<string, string>; hechos: string[] }>({ pasos: [], actuales: {}, hechos: [] });
  const cargar = useCallback(
    () => api<{ pasos: Paso[]; actuales: Record<string, string>; hechos: string[] }>(`/aprender/${slug}/pasos`).then(setDatos).catch(() => {}),
    [slug],
  );
  useEffect(() => {
    void cargar();
    const t = enClase ? window.setInterval(() => { if (document.visibilityState === 'visible') void cargar(); }, 8000) : 0;
    return () => { if (t) window.clearInterval(t); };
  }, [cargar, enClase]);
  const marcar = useCallback(async (pasoId: string, hecho: boolean) => {
    setDatos((d) => ({ ...d, hechos: hecho ? [...d.hechos, pasoId] : d.hechos.filter((x) => x !== pasoId) }));
    try {
      await api(`/pasos/${pasoId}/hecho`, { body: { hecho } });
    } catch (e) {
      toast.error(mensajeDe(e));
      void cargar();
    }
  }, [cargar]);
  const hechos = useMemo(() => new Set(datos.hechos), [datos.hechos]);
  return { pasos: datos.pasos, actuales: datos.actuales, hechos, marcar };
}

interface Aporte { id: string; tipo: 'texto' | 'opcion'; enunciado: string; opciones: string[]; texto: string; opcion: number | null; modulo_id: string; encuentro: string }

function MisAportes({ slug }: { slug: string }) {
  const [aportes, setAportes] = useState<Aporte[] | null>(null);
  useEffect(() => { api<{ aportes: Aporte[] }>(`/aprender/${slug}/aportes`).then((d) => setAportes(d.aportes)).catch(() => setAportes([])); }, [slug]);
  const grupos = useMemo(() => {
    const g = new Map<string, Aporte[]>();
    for (const a of aportes ?? []) g.set(a.encuentro, [...(g.get(a.encuentro) ?? []), a]);
    return [...g.entries()];
  }, [aportes]);

  return (
    <section className="cristal animate-fade-in-up rounded-3xl p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-black"><MessageSquareText className="h-5 w-5 text-accent" /> Mis aportes</h2>
      {aportes && aportes.length === 0 && (
        <p className="mt-2 text-sm text-muted-foreground">En cada encuentro vas a ver un QR en la pantalla: lo escaneás con el celular, das el presente y respondés las consignas de la clase. Lo que respondas queda guardado acá.</p>
      )}
      {grupos.map(([encuentro, lista]) => (
        <div key={encuentro} className="mt-4">
          <p className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">{encuentro}</p>
          <ul className="mt-2 space-y-3">
            {lista.map((a) => (
              <li key={a.id} className="rounded-2xl border border-white/10 bg-card px-4 py-3">
                <p className="text-sm font-bold leading-snug">{a.enunciado}</p>
                <p className="mt-1.5 whitespace-pre-line text-sm text-foreground/80">{a.tipo === 'opcion' ? `Elegiste: ${a.opciones[a.opcion ?? 0]}` : a.texto}</p>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function IngresarCodigo() {
  const navegar = useNavigate();
  const [codigo, setCodigo] = useState('');
  function ir(e: FormEvent) {
    e.preventDefault();
    const limpio = codigo.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (limpio.length >= 4) navegar(`/vivo/${limpio}`);
  }
  return (
    <div className="cristal animate-fade-in-up rounded-3xl p-5">
      <p className="flex items-center gap-2 font-black leading-tight"><QrCode className="h-4 w-4 text-accent" /> Participar en clase</p>
      <p className="mt-1 text-xs text-muted-foreground">Escaneá el QR que aparece en el Zoom o escribí el código.</p>
      <form onSubmit={ir} className="mt-3 flex gap-2">
        <input className="campo font-mono uppercase tracking-[0.3em]" placeholder="ABC123" maxLength={8} value={codigo} onChange={(e) => setCodigo(e.target.value)} aria-label="Código de la clase" />
        <button className="btn-acento shrink-0" disabled={codigo.replace(/[^A-Za-z0-9]/g, '').length < 4}>Entrar</button>
      </form>
    </div>
  );
}

/** «miércoles 16 de diciembre» a partir de AAAA-MM-DD. */
export function diaHasta(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(a!, m! - 1, d!, 12)).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(',', '');
}

function Nivelacion({ datos }: { datos: DatosVivo }) {
  const n = datos.nivelacion;
  if (!n) return null;
  return (
    <div className={cn('animate-fade-in-up rounded-3xl p-5', n.respondido ? 'cristal' : 'border-2 border-accent/40 bg-accent/5')}>
      <p className="flex items-center gap-2 font-black leading-tight"><Gauge className="h-4 w-4 text-accent" /> Test de nivelación</p>
      {n.respondido
        ? <p className="mt-1 text-sm text-muted-foreground">Ya lo respondiste. Gracias: con eso preparamos la clase.</p>
        : <p className="mt-1 text-sm text-muted-foreground">{n.preguntas} preguntas cortas sobre a qué te dedicás y cómo usás la IA. Con tus respuestas preparamos la clase.{n.hasta && <> Completalo hasta el <span className="font-bold text-foreground">{diaHasta(n.hasta)}</span>.</>}</p>}
      <Link to={`/aprender/${datos.curso.slug}/nivelacion`} className={cn('mt-3 w-full', n.respondido ? 'btn-secundario' : 'btn-acento')}>{n.respondido ? 'Ver o cambiar mis respuestas' : 'Hacer el test'}</Link>
    </div>
  );
}

/** El avance de un curso en vivo: encuentros cumplidos, certificado y examen si lo tiene. */
export function AvanceVivo({ datos }: { datos: DatosVivo }) {
  const { curso, certificado } = datos;
  const total = curso.modulos.length;
  const hechos = curso.modulos.filter((m) => cumplido(m, datos.asistencias)).length;
  const todo = total > 0 && hechos === total;
  return (
    <div className="cristal animate-fade-in-up rounded-3xl p-5">
      <div className="flex items-center gap-4">
        <Aro valor={total ? (hechos / total) * 100 : 0} tam={64} grosor={6} />
        <div>
          <p className="text-[11px] font-black uppercase tracking-widest text-accent">Tu avance</p>
          <p className="text-lg font-black leading-tight">Asististe a {hechos} de {total} {total === 1 ? 'encuentro' : 'encuentros'}</p>
        </div>
      </div>
      {certificado
        ? <a href={`/api/certificados/${certificado}/pdf`} target="_blank" rel="noopener noreferrer" className="btn-acento mt-5 w-full"><Award className="h-4 w-4" /> Ver mi certificado</a>
        : curso.requiere_examen
        ? (
          <div className="mt-5">
            <Link to={`/aprender/${curso.slug}/examen`} aria-disabled={!todo} onClick={(e) => { if (!todo) e.preventDefault(); }}
              className={cn('btn-acento w-full', !todo && 'cursor-not-allowed opacity-40 saturate-0')}><ClipboardCheck className="h-4 w-4" /> Rendir el examen final</Link>
            <p className="mt-2 text-xs text-muted-foreground">{todo ? `Se aprueba con ${curso.nota_minima}/100.` : 'Se habilita cuando completes todos los encuentros.'}</p>
          </div>
        )
        : <p className="mt-3 text-xs text-muted-foreground">El certificado sale cuando completás todos los encuentros: dando el presente con el QR en clase o, si faltaste a uno, viendo su grabación entera.</p>}
    </div>
  );
}

/**
 * La escalera del curso («Del chat al agente»): cada escalón es un paso que el alumno hace y se marca solo con su «Lo hice».
 * Los escalones de encuentros que vienen quedan a la vista pero cerrados, para que se vea hacia dónde va el curso.
 */
function Escalera({ escalera, hechos, pasos }: { escalera: Escalon[]; hechos: Set<string>; pasos: Paso[] }) {
  const existe = new Set(pasos.map((p) => p.id));
  const estado = (e: Escalon) => (e.paso_id && hechos.has(e.paso_id) ? 'hecho' : e.paso_id && existe.has(e.paso_id) ? 'abierto' : 'cerrado');
  const subidos = escalera.filter((e) => estado(e) === 'hecho').length;
  const siguiente = escalera.findIndex((e) => estado(e) === 'abierto');
  const ir = (e: Escalon) => {
    if (!e.paso_id) return;
    const li = document.getElementById(`paso-${e.paso_id}`);
    li?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const d = li?.querySelector('details');
    if (d) d.open = true;
  };
  return (
    <section className="cristal animate-fade-in-up overflow-hidden rounded-3xl">
      <div className="flex flex-wrap items-end justify-between gap-3 px-5 pt-5 sm:px-6">
        <div>
          <p className="text-[11px] font-black uppercase tracking-widest text-accent">Tu recorrido</p>
          <h2 className="text-xl font-black leading-tight">Del chat al agente</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Cada escalón le da a la IA un poco más de trabajo propio: primero responde mejor, después lee tus documentos, investiga, sigue tus reglas y construye herramientas. Arriba de todo, actúa sola: eso es un agente.
          </p>
        </div>
        <p className="text-sm font-black">Subiste {subidos} de {escalera.length}</p>
      </div>
      {/* Se dibuja de abajo hacia arriba: el primer escalón abajo a la izquierda y el agente arriba, como meta. */}
      <ol className="mt-5 flex flex-col-reverse gap-1.5 px-5 pb-5 sm:px-6">
        {escalera.map((e, i) => {
          const s = estado(e);
          const esSiguiente = i === siguiente;
          return (
            <li key={i} className="sm:ml-[calc(var(--i)*(100%-26rem)/var(--n))]" style={{ ['--i' as string]: i, ['--n' as string]: Math.max(1, escalera.length - 1) }}>
              <button type="button" disabled={s === 'cerrado'} onClick={() => ir(e)}
                className={cn('flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-all sm:max-w-[26rem]',
                  s === 'hecho' && 'border-emerald-400/40 bg-emerald-500/10 hover:border-emerald-400/70',
                  s === 'abierto' && !esSiguiente && 'border-white/10 bg-card hover:border-accent/50',
                  esSiguiente && 'border-accent bg-accent/10 ring-2 ring-accent/40',
                  s === 'cerrado' && 'cursor-default border-dashed border-white/15 bg-white/[0.02]')}>
                <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-black',
                  s === 'hecho' ? 'bg-emerald-500 text-white' : esSiguiente ? 'bg-accent text-white' : s === 'cerrado' ? 'bg-white/5 text-muted-foreground' : 'bg-foreground/10')}>
                  {s === 'hecho' ? <CheckCircle2 className="h-4 w-4" /> : s === 'cerrado' ? <Lock className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-sm font-black leading-tight', s === 'cerrado' && 'text-foreground/70')}>{e.titulo}</span>
                  <span className="block text-xs leading-snug text-muted-foreground">{e.detalle}</span>
                </span>
                <span className={cn('inline-flex shrink-0 items-center gap-1 text-[10px] font-black uppercase tracking-wider',
                  s === 'hecho' ? 'text-emerald-400' : esSiguiente ? 'text-accent' : 'text-muted-foreground')}>
                  {s === 'hecho' ? 'Hecho' : esSiguiente ? <>Siguiente <ArrowRight className="h-3 w-3" /></> : s === 'cerrado' ? (e.encuentro ? `Encuentro ${e.encuentro}` : 'Próximamente') : 'Pendiente'}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function AulaVivo({ datos, cabecera, opinar }: { datos: DatosVivo; cabecera: ReactNode; opinar: ReactNode }) {
  const { curso } = datos;
  const hechos = curso.modulos.filter((m) => cumplido(m, datos.asistencias)).length;
  const ahora = useAhora();
  const enClase = curso.modulos.some((m) => ['por_empezar', 'en_vivo'].includes(estadoDe(m, ahora)));
  const pasos = usePasos(curso.slug, enClase);
  const actual = Object.values(pasos.actuales)[0] ?? null;
  return (
    <ContextoCurso.Provider value={curso.slug}>
    <div className="container grid gap-8 py-8 lg:grid-cols-[1fr_23rem]">
      <div className="min-w-0 space-y-5">
        <p className="text-sm font-semibold text-muted-foreground"><Link to="/mis-cursos" className="transition-colors hover:text-foreground">Mis cursos</Link> <ChevronRight className="inline h-3.5 w-3.5" /> {curso.titulo}</p>
        <div>
          <ProximoEncuentro datos={datos} />
          {/* Durante la clase, el paso que se está haciendo va pegado al encuentro en vivo. */}
          <PasoAhora pasos={pasos.pasos.filter((p) => pasos.actuales[p.modulo_id] === actual)} actual={actual} hechos={pasos.hechos} alMarcar={pasos.marcar} className="mt-5 animate-fade-in-up" />
          {cabecera}
        </div>
        {!!curso.escalera?.length && <Escalera escalera={curso.escalera} hechos={pasos.hechos} pasos={pasos.pasos} />}
        {curso.modulos.map((m, i) => <Encuentro key={m.id} e={m} n={i + 1} datos={datos} pasos={pasos} />)}
        <CajaHerramientas slug={curso.slug} curso={curso.titulo} />
        <MisAportes slug={curso.slug} />
      </div>
      <aside className="space-y-4">
        <AvanceVivo datos={datos} />
        <Nivelacion datos={datos} />
        <IngresarCodigo />
        <div className="cristal animate-fade-in-up rounded-3xl p-5 text-sm">
          <p className="flex items-center gap-2 font-black leading-tight"><Radio className="h-4 w-4 text-accent" /> Cómo es cada encuentro</p>
          <ol className="mt-3 space-y-2 text-muted-foreground">
            <li><span className="font-bold text-foreground">1.</span> Entrás a Zoom desde el botón de arriba, 15 minutos antes.</li>
            <li><span className="font-bold text-foreground">2.</span> En la clase aparece un QR: lo escaneás con el celular y das el presente.</li>
            <li><span className="font-bold text-foreground">3.</span> Respondés las consignas desde el celular. Quedan en «Mis aportes».</li>
          </ol>
        </div>
        {(datos.certificado || hechos >= 1) && opinar}
      </aside>
    </div>
    </ContextoCurso.Provider>
  );
}

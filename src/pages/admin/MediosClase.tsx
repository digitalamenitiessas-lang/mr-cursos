// Videos y archivos de cada clase en el panel: subir, ver cómo va, reemplazar y borrar.

import { useRef, useState, type DragEvent } from 'react';
import { AlertTriangle, CheckCircle2, FileUp, Film, Loader2, Paperclip, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { descartar, reintentar, subirArchivos, tamano, tituloDeArchivo, useSubidas, type ArchivoServidor, type Subida } from '@/lib/subidas';
import { cn } from '@/lib/util';

/** 754 → «12:34»; 3725 → «1:02:05». */
function reloj(seg: number | null | undefined): string {
  if (!seg) return '';
  const s = Math.round(seg), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

export interface ClaseMedios {
  id: string;
  titulo: string;
  youtube_id: string | null;
  video_id: string | null;
  video: ArchivoServidor | null;
  video_pendiente: ArchivoServidor | null;
  adjuntos: ArchivoServidor[];
}

const EXT_VIDEO = /\.(mp4|mov|m4v|mkv|webm|avi|wmv|mpe?g|3gp)$/i;
const esVideo = (f: File) => f.type.startsWith('video/') || EXT_VIDEO.test(f.name);

function Barra({ valor, className }: { valor: number; className?: string }) {
  return (
    <div className={cn('h-2 overflow-hidden rounded-full bg-foreground/10', className)}>
      <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.max(2, Math.min(100, valor))}%` }} />
    </div>
  );
}

function FilaSubida({ s }: { s: Subida }) {
  const pct = s.bytes ? (s.enviados / s.bytes) * 100 : 0;
  return (
    <div className="rounded-xl border bg-background/60 p-3">
      <div className="flex items-center gap-2 text-sm">
        {s.estado === 'error' ? <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" /> : s.estado === 'listo' ? <CheckCircle2 className="h-4 w-4 shrink-0 text-exito" /> : <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent" />}
        <span className="min-w-0 flex-1 truncate font-semibold">{s.nombre}</span>
        <span className="shrink-0 text-xs font-semibold text-muted-foreground">
          {s.estado === 'esperando' ? 'En espera' : s.estado === 'listo' ? 'Subido' : s.estado === 'error' ? 'Falló' : `${Math.floor(pct)}% de ${tamano(s.bytes)}`}
        </span>
        {s.estado === 'error' && <button type="button" className="btn-fantasma btn-chico" onClick={() => reintentar(s.clave)} aria-label="Reintentar"><RotateCcw className="h-3.5 w-3.5" /></button>}
        {(s.estado === 'error' || s.estado === 'esperando') && <button type="button" className="btn-fantasma btn-chico" onClick={() => descartar(s.clave)} aria-label="Descartar"><X className="h-3.5 w-3.5" /></button>}
      </div>
      {s.estado !== 'error' && <Barra valor={s.estado === 'listo' ? 100 : pct} className="mt-2" />}
      {s.error && <p className="mt-1.5 text-xs font-medium text-red-600">{s.error}</p>}
    </div>
  );
}

/** Zona para soltar archivos (o elegirlos). */
function Zona({ multiple, aceptar, texto, ayuda, alElegir, chica }: { multiple?: boolean; aceptar?: string; texto: string; ayuda?: string; alElegir: (f: File[]) => void; chica?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [encima, setEncima] = useState(false);
  const soltar = (e: DragEvent) => { e.preventDefault(); setEncima(false); const f = [...e.dataTransfer.files]; if (f.length) alElegir(multiple ? f : f.slice(0, 1)); };
  return (
    <button type="button" onClick={() => input.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setEncima(true); }} onDragLeave={() => setEncima(false)} onDrop={soltar}
      className={cn('flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed text-center transition-all duration-300',
        chica ? 'px-4 py-4' : 'px-6 py-8', encima ? 'border-accent bg-accent/10' : 'border-foreground/15 hover:border-accent/50 hover:bg-accent/5')}>
      <Upload className={cn('text-accent', chica ? 'h-5 w-5' : 'h-7 w-7')} />
      <span className="text-sm font-bold">{texto}</span>
      {ayuda && <span className="text-xs font-medium text-muted-foreground">{ayuda}</span>}
      <input ref={input} type="file" hidden multiple={multiple} accept={aceptar}
        onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) alElegir(f); }} />
    </button>
  );
}

export function VideoClase({ clase, recargar }: { clase: ClaseMedios; recargar: () => void }) {
  const subidas = useSubidas().filter((s) => s.claseId === clase.id && s.tipo === 'video');
  const [reemplazando, setReemplazando] = useState(false);
  const pendiente = clase.video_pendiente;

  function elegir(f: File[]) {
    const video = f[0];
    if (!esVideo(video)) { toast.error('Ese archivo no parece un video. Subí un MP4 o MOV.'); return; }
    setReemplazando(false);
    subirArchivos(clase.id, 'video', [video]);
  }

  async function quitar(a: ArchivoServidor) {
    if (!window.confirm(`¿Borrar el video «${a.nombre}» de esta clase? Se borra del servidor.`)) return;
    try { await api(`/admin/archivos/${a.id}`, { metodo: 'DELETE' }); toast.success('Video borrado.'); recargar(); } catch (e) { toast.error(mensajeDe(e)); }
  }

  return (
    <div className="space-y-3">
      {subidas.map((s) => <FilaSubida key={s.clave} s={s} />)}

      {pendiente && pendiente.estado === 'procesando' && (
        <div className="rounded-xl border border-accent/30 bg-accent/5 p-3">
          <p className="flex items-center gap-2 text-sm font-bold"><Loader2 className="h-4 w-4 animate-spin text-accent" /> Preparando el video para la web… {pendiente.avance ? `${pendiente.avance}%` : ''}</p>
          <Barra valor={pendiente.avance ?? 3} className="mt-2" />
          <p className="mt-1.5 text-xs text-muted-foreground">Podés seguir trabajando o cerrar esta página: el servidor lo termina solo{clase.video ? ' y reemplaza al video actual' : ''}.</p>
        </div>
      )}
      {pendiente && pendiente.estado === 'error' && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertTriangle className="h-4 w-4 shrink-0" /> <span className="flex-1">{pendiente.error || 'No se pudo procesar el video.'}</span>
          <button type="button" className="btn-fantasma btn-chico" onClick={() => void quitar(pendiente)}>Descartar</button>
        </div>
      )}

      {clase.video ? (
        <div className="overflow-hidden rounded-2xl border bg-card">
          <video src={`/api/archivos/${clase.video.id}`} poster={`/api/archivos/${clase.video.id}/miniatura`} controls preload="metadata" className="aspect-video w-full bg-black" />
          <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
            <Film className="h-4 w-4 shrink-0 text-accent" />
            <span className="min-w-0 flex-1 truncate font-semibold">{clase.video.nombre}</span>
            <span className="text-xs font-semibold text-muted-foreground">{[reloj(clase.video.duracion_seg), tamano(clase.video.bytes)].filter(Boolean).join(' · ')}</span>
            <button type="button" className="btn-secundario btn-chico" onClick={() => setReemplazando(!reemplazando)}><RotateCcw className="h-3.5 w-3.5" /> Reemplazar</button>
            <button type="button" className="btn-fantasma btn-chico" onClick={() => void quitar(clase.video!)} aria-label="Borrar video"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
          <EstadoTranscripcion video={clase.video} recargar={recargar} />
          {reemplazando && <div className="border-t p-4"><Zona aceptar="video/*" texto="Elegí el video nuevo" ayuda="Reemplaza al actual cuando termine de prepararse." alElegir={elegir} chica /></div>}
        </div>
      ) : !subidas.length && !(pendiente && pendiente.estado === 'procesando') && (
        <Zona aceptar="video/*" texto="Subir el video de la clase" ayuda="Arrastralo acá o hacé clic. MP4 o MOV, hasta 6 GB (la grabación de Zoom sirve tal cual)." alElegir={elegir} />
      )}
    </div>
  );
}

const TEXTO_TRANSCRIPCION = {
  pendiente: 'Transcripción en espera',
  procesando: 'Transcribiendo el audio…',
  listo: 'Transcripción, subtítulos y capítulos listos',
  error: 'No se pudo transcribir',
  sin_clave: 'Falta la clave de Whisper en el servidor para transcribir',
} as const;

function EstadoTranscripcion({ video, recargar }: { video: ArchivoServidor; recargar: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  const estado = video.transcripcion_estado;
  if (!estado) return null;
  async function reintentar() {
    setOcupado(true);
    try { await api(`/admin/archivos/${video.id}/transcribir`, { metodo: 'POST' }); toast.success('Se vuelve a transcribir. Tarda unos minutos.'); recargar(); }
    catch (e) { toast.error(mensajeDe(e)); } finally { setOcupado(false); }
  }
  return (
    <div className={cn('flex flex-wrap items-center gap-2 border-t px-4 py-2.5 text-xs font-semibold', estado === 'error' ? 'text-red-600' : estado === 'listo' ? 'text-exito' : 'text-muted-foreground')}>
      {estado === 'procesando' || estado === 'pendiente' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : estado === 'listo' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
      <span className="flex-1">{TEXTO_TRANSCRIPCION[estado]}{video.liviano ? ' · versión liviana lista' : ''}</span>
      {(estado === 'error' || estado === 'listo' || estado === 'sin_clave') && (
        <button type="button" className="btn-fantasma btn-chico" onClick={reintentar} disabled={ocupado}>{ocupado ? <Loader2 className="h-3 w-3 animate-spin" /> : <RotateCcw className="h-3 w-3" />} {estado === 'listo' ? 'Volver a transcribir' : 'Reintentar'}</button>
      )}
    </div>
  );
}

export function AdjuntosClase({ clase, recargar }: { clase: ClaseMedios; recargar: () => void }) {
  const subidas = useSubidas().filter((s) => s.claseId === clase.id && s.tipo === 'adjunto');

  async function quitar(a: ArchivoServidor) {
    if (!window.confirm(`¿Borrar «${a.nombre}»?`)) return;
    try { await api(`/admin/archivos/${a.id}`, { metodo: 'DELETE' }); recargar(); } catch (e) { toast.error(mensajeDe(e)); }
  }

  return (
    <div className="space-y-2">
      {clase.adjuntos.filter((a) => a.estado === 'listo').map((a) => (
        <div key={a.id} className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2.5 text-sm">
          <Paperclip className="h-4 w-4 shrink-0 text-accent" />
          <a href={`/api/archivos/${a.id}`} className="min-w-0 flex-1 truncate font-semibold hover:underline">{a.nombre}</a>
          <span className="text-xs text-muted-foreground">{tamano(a.bytes)}</span>
          <button type="button" className="btn-fantasma btn-chico" onClick={() => void quitar(a)} aria-label={`Borrar ${a.nombre}`}><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      ))}
      {subidas.map((s) => <FilaSubida key={s.clave} s={s} />)}
      <Zona multiple chica texto="Agregar archivos para descargar" ayuda="PDF, Word, Excel, PowerPoint, imágenes o ZIP, hasta 150 MB cada uno." alElegir={(f) => subirArchivos(clase.id, 'adjunto', f)} />
    </div>
  );
}

/** Etiqueta del estado del video en la lista de clases. */
export function EstadoVideo({ clase }: { clase: ClaseMedios }) {
  const subiendo = useSubidas().some((s) => s.claseId === clase.id && s.tipo === 'video' && s.estado !== 'listo' && s.estado !== 'error');
  if (subiendo) return <span className="insignia bg-sky-100 text-sky-900"><Loader2 className="h-3 w-3 animate-spin" /> subiendo</span>;
  if (clase.video_pendiente?.estado === 'procesando') return <span className="insignia bg-sky-100 text-sky-900"><Loader2 className="h-3 w-3 animate-spin" /> preparando {clase.video_pendiente.avance ? `${clase.video_pendiente.avance}%` : ''}</span>;
  if (clase.video) return <span className="insignia bg-emerald-100 text-emerald-900"><Film className="h-3 w-3" /> video</span>;
  if (clase.youtube_id) return <span className="insignia bg-emerald-100 text-emerald-900">YouTube</span>;
  return <span className="insignia bg-amber-100 text-amber-900">sin video</span>;
}

/** Crea una clase por video (título = nombre del archivo) y los sube en orden. */
export function ClasesDesdeVideos({ moduloId, alCrear }: { moduloId: string; alCrear: () => void }) {
  const [creando, setCreando] = useState(false);
  async function elegir(f: File[]) {
    const videos = f.filter(esVideo).sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
    if (!videos.length) { toast.error('No elegiste ningún video.'); return; }
    setCreando(true);
    try {
      for (const v of videos) {
        const { id } = await api<{ id: string }>(`/admin/modulos/${moduloId}/clases`, { body: { titulo: tituloDeArchivo(v.name) } });
        subirArchivos(id, 'video', [v]);
      }
      toast.success(videos.length === 1 ? 'Clase creada. El video se está subiendo.' : `${videos.length} clases creadas. Los videos se suben de a uno.`);
      alCrear();
    } catch (e) {
      toast.error(mensajeDe(e));
    } finally {
      setCreando(false);
    }
  }
  if (creando) return <p className="flex items-center gap-2 px-5 py-4 text-sm font-bold text-accent"><Loader2 className="h-4 w-4 animate-spin" /> Creando las clases…</p>;
  return (
    <div className="px-5 pb-4">
      <Zona multiple chica aceptar="video/*" texto="Agregar clases desde videos"
        ayuda="Elegí uno o varios videos: se crea una clase por video, con el nombre del archivo como título." alElegir={(f) => void elegir(f)} />
    </div>
  );
}

/** Lista flotante con lo que se está subiendo, visible en todo el panel. */
export function PanelSubidas() {
  const subidas = useSubidas();
  const [abierto, setAbierto] = useState(true);
  if (!subidas.length) return null;
  const activas = subidas.filter((s) => s.estado === 'esperando' || s.estado === 'subiendo').length;
  return (
    <div className="fixed bottom-4 right-4 z-40 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border bg-card shadow-strong">
      <button type="button" onClick={() => setAbierto(!abierto)} className="flex w-full items-center gap-2 bg-navy-deep px-4 py-3 text-left text-sm font-bold text-white">
        <FileUp className="h-4 w-4" /> {activas ? `Subiendo ${activas} ${activas === 1 ? 'archivo' : 'archivos'}… no cierres esta pestaña` : 'Subidas terminadas'}
      </button>
      {abierto && <div className="max-h-72 space-y-2 overflow-y-auto p-3">{subidas.map((s) => <FilaSubida key={s.clave} s={s} />)}</div>}
    </div>
  );
}

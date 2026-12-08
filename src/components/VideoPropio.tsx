// Reproductor de los videos subidos a la plataforma. El archivo lo sirve el servidor solo a inscriptos
// (y por partes, así se puede adelantar).
// - Recuerda dónde quedó cada alumno (en el navegador y en el servidor, para seguir desde otro dispositivo).
// - Marca la clase como vista al llegar al 90 %.
// - Subtítulos (los genera la transcripción automática), velocidad y calidad liviana para conexiones lentas.
// - Marca de agua con el email del alumno, que se mueve: desalienta grabar y compartir el curso.

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Captions, Gauge, Maximize, Minimize } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/util';

const VELOCIDADES = [1, 1.25, 1.5, 1.75, 2];
const LUGARES = ['left-[6%] top-[8%]', 'right-[6%] top-[12%]', 'left-[10%] bottom-[22%]', 'right-[8%] bottom-[26%]', 'left-[35%] top-[40%]', 'right-[30%] top-[25%]'];

export interface ControlVideo { ir: (segundo: number) => void }

interface Props {
  videoId: string;
  claseId: string;
  titulo: string;
  subtitulos: boolean;
  liviano: boolean;
  marca: string;
  posicionInicial?: number | null;
  alAvanzar?: (segundo: number) => void;
  alCompletar?: () => void;
}

function conexionLenta(): boolean {
  const c = (navigator as any).connection;
  return !!c && (c.saveData || ['slow-2g', '2g', '3g'].includes(c.effectiveType));
}

const VideoPropio = forwardRef<ControlVideo, Props>(function VideoPropio(
  { videoId, claseId, titulo, subtitulos, liviano, marca, posicionInicial, alAvanzar, alCompletar }, ref,
) {
  const caja = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const clave = `mr-cursos:posicion:${videoId}`;
  const [velocidad, setVelocidad] = useState(() => Number(localStorage.getItem('mr-cursos:velocidad')) || 1);
  const [calidad, setCalidad] = useState<'alta' | 'liviana'>(() =>
    liviano && (localStorage.getItem('mr-cursos:calidad') === 'liviana' || (!localStorage.getItem('mr-cursos:calidad') && conexionLenta())) ? 'liviana' : 'alta');
  const [conSubtitulos, setConSubtitulos] = useState(() => localStorage.getItem('mr-cursos:subtitulos') === '1');
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  const [lugarMarca, setLugarMarca] = useState(0);
  const aviso = useRef({ alAvanzar, alCompletar });
  aviso.current = { alAvanzar, alCompletar };
  /** Al cambiar de calidad se retoma en el mismo segundo. */
  const retomar = useRef<{ segundo: number; seguir: boolean } | null>(null);

  useImperativeHandle(ref, () => ({
    ir: (s: number) => { const v = video.current; if (!v) return; v.currentTime = s; void v.play().catch(() => {}); },
  }), []);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let ultimoLocal = 0;
    let ultimoServidor = 0;
    let completada = false;
    const guardarServidor = () => {
      if (!v.duration || !Number.isFinite(v.duration) || v.currentTime < 1) return;
      void api(`/clases/${claseId}/posicion`, { metodo: 'PUT', body: { segundos: Math.floor(v.currentTime), duracion: Math.floor(v.duration) } }).catch(() => {});
    };
    const alCargar = () => {
      v.playbackRate = Number(localStorage.getItem('mr-cursos:velocidad')) || 1;
      if (retomar.current) {
        v.currentTime = retomar.current.segundo;
        if (retomar.current.seguir) void v.play().catch(() => {});
        retomar.current = null;
        return;
      }
      const guardado = Math.max(Number(localStorage.getItem(clave)) || 0, posicionInicial || 0);
      if (guardado > 5 && guardado < v.duration - 10) v.currentTime = guardado;
    };
    const alTiempo = () => {
      const t = v.currentTime;
      aviso.current.alAvanzar?.(t);
      if (Math.abs(t - ultimoLocal) >= 5) { ultimoLocal = t; localStorage.setItem(clave, String(Math.floor(t))); }
      if (Math.abs(t - ultimoServidor) >= 20) { ultimoServidor = t; guardarServidor(); }
      if (!completada && v.duration && t / v.duration >= 0.9) { completada = true; aviso.current.alCompletar?.(); }
    };
    const alPausa = () => guardarServidor();
    const alFin = () => { localStorage.removeItem(clave); guardarServidor(); if (!completada) { completada = true; aviso.current.alCompletar?.(); } };
    v.addEventListener('loadedmetadata', alCargar);
    v.addEventListener('timeupdate', alTiempo);
    v.addEventListener('pause', alPausa);
    v.addEventListener('ended', alFin);
    return () => {
      guardarServidor();
      v.removeEventListener('loadedmetadata', alCargar);
      v.removeEventListener('timeupdate', alTiempo);
      v.removeEventListener('pause', alPausa);
      v.removeEventListener('ended', alFin);
    };
  }, [clave, claseId, calidad]); // eslint-disable-line react-hooks/exhaustive-deps

  // Subtítulos: se muestran u ocultan según la preferencia del alumno.
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const poner = () => { for (const t of Array.from(v.textTracks)) t.mode = conSubtitulos ? 'showing' : 'hidden'; };
    poner();
    v.textTracks.addEventListener?.('addtrack', poner);
    return () => v.textTracks.removeEventListener?.('addtrack', poner);
  }, [conSubtitulos, subtitulos, calidad]);

  // La marca de agua cambia de lugar cada 25 segundos.
  useEffect(() => {
    const t = window.setInterval(() => setLugarMarca((n) => (n + 1 + Math.floor(Math.random() * 3)) % LUGARES.length), 25_000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const cambio = () => setPantallaCompleta(document.fullscreenElement === caja.current);
    document.addEventListener('fullscreenchange', cambio);
    return () => document.removeEventListener('fullscreenchange', cambio);
  }, []);

  function cambiarVelocidad(n: number) {
    setVelocidad(n);
    localStorage.setItem('mr-cursos:velocidad', String(n));
    if (video.current) video.current.playbackRate = n;
  }

  function cambiarCalidad(c: 'alta' | 'liviana') {
    if (c === calidad) return;
    const v = video.current;
    retomar.current = v ? { segundo: v.currentTime, seguir: !v.paused } : null;
    localStorage.setItem('mr-cursos:calidad', c);
    setCalidad(c);
  }

  function alternarSubtitulos() {
    localStorage.setItem('mr-cursos:subtitulos', conSubtitulos ? '0' : '1');
    setConSubtitulos(!conSubtitulos);
  }

  function alternarPantalla() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (caja.current?.requestFullscreen) void caja.current.requestFullscreen();
    else (video.current as any)?.webkitEnterFullscreen?.(); // iPhone: solo deja la pantalla completa del propio video
  }

  return (
    <div ref={caja} className={cn('group/video relative bg-black', pantallaCompleta && 'flex items-center')}>
      <video
        key={calidad}
        ref={video}
        src={`/api/archivos/${videoId}${calidad === 'liviana' ? '?calidad=liviana' : ''}`}
        poster={`/api/archivos/${videoId}/miniatura`}
        controls
        playsInline
        preload="metadata"
        controlsList="nodownload nofullscreen"
        disablePictureInPicture
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={alternarPantalla}
        aria-label={titulo}
        className="aspect-video w-full"
      >
        {subtitulos && <track kind="subtitles" srcLang="es" label="Español" src={`/api/archivos/${videoId}/subtitulos`} />}
      </video>

      {marca && (
        <span aria-hidden className={cn('pointer-events-none absolute select-none text-[11px] font-semibold tracking-wide text-white/25 transition-all duration-1000 sm:text-xs', LUGARES[lugarMarca])}>
          {marca}
        </span>
      )}

      <div className="absolute right-3 top-3 flex flex-wrap items-center justify-end gap-1.5 opacity-0 transition-opacity duration-300 focus-within:opacity-100 group-hover/video:opacity-100">
        <div className="flex gap-0.5 rounded-full bg-black/65 p-1 backdrop-blur" role="group" aria-label="Velocidad">
          {VELOCIDADES.map((n) => (
            <button key={n} type="button" onClick={() => cambiarVelocidad(n)} aria-pressed={velocidad === n}
              className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold', velocidad === n ? 'bg-white text-black' : 'text-white/80 hover:text-white')}>
              {n}x
            </button>
          ))}
        </div>
        {liviano && (
          <button type="button" onClick={() => cambiarCalidad(calidad === 'alta' ? 'liviana' : 'alta')} title="Calidad liviana para conexiones lentas"
            className="flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-bold text-white/90 backdrop-blur hover:text-white">
            <Gauge className="h-3.5 w-3.5" /> {calidad === 'alta' ? 'Alta' : 'Liviana'}
          </button>
        )}
        {subtitulos && (
          <button type="button" onClick={alternarSubtitulos} aria-pressed={conSubtitulos} title="Subtítulos"
            className={cn('flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold backdrop-blur', conSubtitulos ? 'bg-white text-black' : 'bg-black/65 text-white/90 hover:text-white')}>
            <Captions className="h-3.5 w-3.5" /> CC
          </button>
        )}
        <button type="button" onClick={alternarPantalla} aria-label={pantallaCompleta ? 'Salir de pantalla completa' : 'Pantalla completa'}
          className="rounded-full bg-black/65 p-1.5 text-white/90 backdrop-blur hover:text-white">
          {pantallaCompleta ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
        </button>
      </div>
    </div>
  );
});

export default VideoPropio;

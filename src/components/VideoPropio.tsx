// Reproductor de los videos subidos a la plataforma. El archivo lo sirve el servidor solo a inscriptos
// (y por partes, así se puede adelantar). Recuerda dónde quedó cada alumno en cada clase.

import { useEffect, useRef, useState } from 'react';

const VELOCIDADES = [1, 1.25, 1.5, 1.75, 2];

export default function VideoPropio({ videoId, titulo, alTerminar }: { videoId: string; titulo: string; alTerminar?: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const clave = `mr-cursos:posicion:${videoId}`;
  const [velocidad, setVelocidad] = useState(() => Number(localStorage.getItem('mr-cursos:velocidad')) || 1);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let ultimo = 0;
    const alCargar = () => {
      const guardado = Number(localStorage.getItem(clave));
      if (guardado > 5 && guardado < v.duration - 10) v.currentTime = guardado;
      v.playbackRate = velocidad;
    };
    const alAvanzar = () => {
      if (Math.abs(v.currentTime - ultimo) < 5) return;
      ultimo = v.currentTime;
      localStorage.setItem(clave, String(Math.floor(v.currentTime)));
    };
    const alFin = () => { localStorage.removeItem(clave); alTerminar?.(); };
    v.addEventListener('loadedmetadata', alCargar);
    v.addEventListener('timeupdate', alAvanzar);
    v.addEventListener('ended', alFin);
    return () => {
      v.removeEventListener('loadedmetadata', alCargar);
      v.removeEventListener('timeupdate', alAvanzar);
      v.removeEventListener('ended', alFin);
    };
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps

  function cambiarVelocidad(n: number) {
    setVelocidad(n);
    localStorage.setItem('mr-cursos:velocidad', String(n));
    if (video.current) video.current.playbackRate = n;
  }

  return (
    <div className="group/video relative bg-black">
      <video
        ref={video}
        src={`/api/archivos/${videoId}`}
        poster={`/api/archivos/${videoId}/miniatura`}
        controls
        playsInline
        preload="metadata"
        controlsList="nodownload"
        onContextMenu={(e) => e.preventDefault()}
        aria-label={titulo}
        className="aspect-video w-full"
      />
      <div className="absolute right-3 top-3 flex gap-1 rounded-full bg-black/60 p-1 opacity-0 backdrop-blur transition-opacity duration-300 focus-within:opacity-100 group-hover/video:opacity-100">
        {VELOCIDADES.map((n) => (
          <button key={n} type="button" onClick={() => cambiarVelocidad(n)} aria-pressed={velocidad === n}
            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${velocidad === n ? 'bg-white text-black' : 'text-white/80 hover:text-white'}`}>
            {n}x
          </button>
        ))}
      </div>
    </div>
  );
}

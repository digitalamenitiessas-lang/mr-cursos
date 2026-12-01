// Reproductor de YouTube (dominio sin cookies). Usa la API de iframes para saber cuándo terminó el video
// y marcar la clase como vista. El id del video solo llega del servidor a alumnos inscriptos.

import { useEffect, useRef } from 'react';

declare global {
  interface Window { YT?: any; onYouTubeIframeAPIReady?: () => void }
}

let apiLista: Promise<void> | null = null;
function cargarApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  return (apiLista ??= new Promise((resolver) => {
    const previo = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { previo?.(); resolver(); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    document.head.appendChild(s);
  }));
}

export default function Reproductor({ youtubeId, titulo, alTerminar }: { youtubeId: string; titulo: string; alTerminar?: () => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const aviso = useRef(alTerminar);
  aviso.current = alTerminar;

  useEffect(() => {
    let player: any;
    let vigente = true;
    const destino = document.createElement('div');
    caja.current?.appendChild(destino);

    void cargarApi().then(() => {
      if (!vigente) return;
      player = new window.YT.Player(destino, {
        videoId: youtubeId,
        host: 'https://www.youtube-nocookie.com',
        width: '100%',
        height: '100%',
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
        events: {
          onReady: (e: any) => e.target.getIframe()?.setAttribute('title', titulo),
          onStateChange: (e: any) => { if (e.data === 0) aviso.current?.(); }, // 0 = terminó
        },
      });
    });

    return () => {
      vigente = false;
      try { player?.destroy(); } catch { /* ya no está */ }
      destino.remove();
    };
  }, [youtubeId, titulo]);

  return <div ref={caja} className="aspect-video w-full overflow-hidden rounded-lg bg-black [&>iframe]:h-full [&>iframe]:w-full" />;
}

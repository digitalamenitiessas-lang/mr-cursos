// Tutor con IA del curso: una pestaña fija al costado, con el logo MR, que abre un panel de chat.

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { Aviso, Cargando, Texto } from '@/components/ui';
import { cn } from '@/lib/util';
import monograma from '@/assets/monograma-blanco.svg';

function Tutor({ slug, claseId }: { slug: string; claseId: string | null }) {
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
      <div className="max-h-[calc(100vh-15rem)] space-y-3 overflow-y-auto rounded-2xl border bg-white/[0.03] p-4">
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


export function TutorLateral({ slug, claseId }: { slug: string; claseId: string | null }) {
  const [abierto, setAbierto] = useState(false);
  useEffect(() => {
    if (!abierto) return;
    const cerrar = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false); };
    window.addEventListener('keydown', cerrar);
    return () => window.removeEventListener('keydown', cerrar);
  }, [abierto]);

  return (
    <>
      {!abierto && (
        <button type="button" onClick={() => setAbierto(true)} aria-label="Abrir el tutor del curso"
          className="group fixed right-0 top-1/2 z-40 flex -translate-y-1/2 flex-col items-center gap-2 rounded-l-2xl border border-r-0 border-white/15 bg-navy-deep px-2.5 py-4 text-white shadow-[0_10px_40px_-10px_rgba(0,0,0,0.7)] transition-all duration-300 hover:pr-4">
          <img src={monograma} alt="" className="h-5 w-auto" />
          <span className="text-[11px] font-black uppercase tracking-widest [writing-mode:vertical-rl] rotate-180">Tutor IA</span>
        </button>
      )}
      {abierto && <div className="fixed inset-0 z-[60] bg-black/40 animate-fade-in sm:bg-black/20" onClick={() => setAbierto(false)} aria-hidden />}
      <aside aria-label="Tutor del curso" aria-hidden={!abierto}
        className={cn('dark fixed inset-y-0 right-0 z-[70] flex w-full flex-col border-l border-white/10 bg-background text-foreground shadow-2xl transition-transform duration-300 sm:w-[27rem]', abierto ? 'translate-x-0' : 'translate-x-full')}>
        <div className="flex items-center gap-3 border-b border-white/10 bg-navy-deep px-5 py-4 text-white">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10"><img src={monograma} alt="" className="h-4 w-auto" /></span>
          <div className="flex-1">
            <p className="font-black leading-tight">Tutor del curso</p>
            <p className="text-xs text-white/60">Responde con el material de las clases</p>
          </div>
          <button type="button" onClick={() => setAbierto(false)} className="rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Cerrar el tutor"><X className="h-5 w-5" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{abierto && <Tutor slug={slug} claseId={claseId} />}</div>
      </aside>
    </>
  );
}

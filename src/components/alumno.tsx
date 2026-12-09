// Piezas de la experiencia del alumno: estrellas, ventana, ayuda por WhatsApp e instalar la app.

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, MessageCircle, Smartphone, Star, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { cn } from '@/lib/util';

/** WhatsApp del estudio para consultas sobre los cursos. */
export const WHATSAPP_AYUDA = '5493813007791';

export function Estrellas({ valor, tam = 'h-4 w-4', alElegir }: { valor: number; tam?: string; alElegir?: (n: number) => void }) {
  const [sobre, setSobre] = useState(0);
  const mostrar = sobre || valor;
  return (
    <span className="inline-flex items-center gap-0.5" role={alElegir ? 'radiogroup' : 'img'} aria-label={alElegir ? 'Calificación' : `${valor} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const llena = n <= Math.round(mostrar);
        const icono = <Star className={cn(tam, llena ? 'fill-amber-400 text-amber-400' : 'text-foreground/20')} />;
        return alElegir ? (
          <button key={n} type="button" role="radio" aria-checked={valor === n} aria-label={`${n} ${n === 1 ? 'estrella' : 'estrellas'}`}
            onMouseEnter={() => setSobre(n)} onMouseLeave={() => setSobre(0)} onClick={() => alElegir(n)} className="p-0.5 transition-transform hover:scale-110">
            {icono}
          </button>
        ) : <span key={n}>{icono}</span>;
      })}
    </span>
  );
}

export function Ventana({ abierta, alCerrar, titulo, children, ancha }: { abierta: boolean; alCerrar: () => void; titulo: string; children: ReactNode; ancha?: boolean }) {
  useEffect(() => {
    if (!abierta) return;
    const alTecla = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar(); };
    window.addEventListener('keydown', alTecla);
    const desborde = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', alTecla); document.body.style.overflow = desborde; };
  }, [abierta, alCerrar]);
  if (!abierta) return null;
  // Va directo al body: así queda por encima del encabezado aunque la página arme sus propias capas.
  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm animate-fade-in" onClick={alCerrar} role="dialog" aria-modal="true" aria-label={titulo}>
      <div className={cn('w-full overflow-hidden rounded-3xl bg-card shadow-strong animate-scale-in', ancha ? 'max-w-4xl' : 'max-w-lg')} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
          <p className="min-w-0 truncate font-black">{titulo}</p>
          <button type="button" onClick={alCerrar} aria-label="Cerrar" className="rounded-full p-1.5 text-muted-foreground hover:bg-foreground/5 hover:text-foreground"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Botón flotante para escribir al estudio por WhatsApp, con el curso ya mencionado. */
export function BotonAyuda({ curso }: { curso?: string }) {
  const texto = encodeURIComponent(curso ? `Hola, tengo una consulta sobre el curso «${curso}».` : 'Hola, tengo una consulta sobre los cursos.');
  return (
    <a href={`https://wa.me/${WHATSAPP_AYUDA}?text=${texto}`} target="_blank" rel="noopener noreferrer"
      className="group fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full bg-[#25d366] px-4 py-3 text-sm font-black text-white shadow-strong transition-transform hover:scale-105">
      <MessageCircle className="h-5 w-5" /> <span className="hidden sm:inline">¿Necesitás ayuda?</span>
    </a>
  );
}

// El aviso del navegador para instalar la app llega una vez: se guarda para usarlo cuando el alumno toque el botón.
let avisoInstalar: any = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); avisoInstalar = e; window.dispatchEvent(new Event('mr-instalable')); });
}

const yaInstalada = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;
const esIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

/** Ofrece instalar los cursos como app en el celular o la computadora (con ícono propio). */
export function InstalarApp({ className }: { className?: string }) {
  const [puede, setPuede] = useState(() => !!avisoInstalar);
  const [ayudaIphone, setAyudaIphone] = useState(false);
  const [oculto, setOculto] = useState(() => localStorage.getItem('mr-cursos:instalar-oculto') === '1');
  useEffect(() => {
    const listo = () => setPuede(true);
    window.addEventListener('mr-instalable', listo);
    return () => window.removeEventListener('mr-instalable', listo);
  }, []);
  if (oculto || yaInstalada() || (!puede && !esIphone())) return null;

  async function instalar() {
    if (!avisoInstalar) { setAyudaIphone(true); return; }
    avisoInstalar.prompt();
    await avisoInstalar.userChoice.catch(() => null);
    avisoInstalar = null;
    setPuede(false);
  }

  return (
    <div className={cn('flex flex-col gap-3 rounded-3xl border bg-card p-5 shadow-soft sm:flex-row sm:items-center', className)}>
      <Smartphone className="h-8 w-8 shrink-0 text-accent" />
      <div className="flex-1">
        <p className="font-black">Tené los cursos a un toque</p>
        <p className="text-sm text-muted-foreground">
          {ayudaIphone
            ? 'En el iPhone: tocá el botón Compartir de Safari y elegí «Agregar a inicio».'
            : 'Instalalos como app: quedan con su ícono en la pantalla de inicio y abren directo en tus cursos.'}
        </p>
      </div>
      <div className="flex gap-2">
        {!ayudaIphone && <button type="button" onClick={instalar} className="btn-primario">Instalar</button>}
        <button type="button" onClick={() => { localStorage.setItem('mr-cursos:instalar-oculto', '1'); setOculto(true); }} className="btn-fantasma">Ahora no</button>
      </div>
    </div>
  );
}

/** Por qué pedimos el WhatsApp: se muestra igual en la compra y en el aula. */
export const MOTIVO_WHATSAPP = 'Por WhatsApp te mandamos el enlace de Zoom, el recordatorio antes de cada encuentro y el material de la clase.';

/** Recuadro del aula para quien se inscribió sin dejar su WhatsApp. */
export function PedirWhatsapp({ claro = false }: { claro?: boolean }) {
  const { usuario, recargar } = useSesion();
  const [numero, setNumero] = useState('');
  const [guardando, setGuardando] = useState(false);
  if (!usuario || usuario.whatsapp) return null;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    try {
      await api('/auth/whatsapp', { metodo: 'PUT', body: { whatsapp: numero } });
      await recargar();
      toast.success('Listo, te escribimos por WhatsApp antes del encuentro.');
    } catch (err) {
      toast.error(mensajeDe(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} className={cn('mb-5 rounded-2xl border p-5 shadow-medium', claro ? 'border-emerald-300 bg-emerald-50 text-emerald-950' : 'border-emerald-400/40 bg-emerald-500/10')}>
      <p className="flex items-center gap-2 font-black"><MessageCircle className="h-5 w-5 text-emerald-500" /> Dejanos tu WhatsApp</p>
      <p className={cn('mt-1 text-sm font-medium', claro ? 'text-emerald-900/80' : 'text-muted-foreground')}>{MOTIVO_WHATSAPP}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input className="campo flex-1" type="tel" inputMode="tel" autoComplete="tel" placeholder="Ej.: 381 555 1234" required value={numero} onChange={(e) => setNumero(e.target.value)} aria-label="Tu WhatsApp" />
        <button className="btn-primario shrink-0" disabled={guardando}>{guardando && <Loader2 className="h-4 w-4 animate-spin" />} Guardar</button>
      </div>
    </form>
  );
}

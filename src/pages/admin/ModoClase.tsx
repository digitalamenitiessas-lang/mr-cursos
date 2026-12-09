// Modo clase de un encuentro en vivo: QR para dar el presente, consignas para responder desde el celular
// y las respuestas llegando en el momento. Se deja abierto durante el Zoom.

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Expand, Loader2, Lock, LockOpen, Radio, Trash2, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { Aviso, Cargando } from '@/components/ui';
import { cn } from '@/lib/util';
import { horario } from '@/components/vivo';

interface Alumno { id: string; nombre: string; apellido: string; origen: 'qr' | 'manual' | null; presente_desde: string | null }
interface Respuesta { nombre: string; texto: string; opcion: number | null }
interface Consigna { id: string; tipo: 'texto' | 'opcion'; enunciado: string; opciones: string[]; abierta: boolean; created_at: string; respuestas: Respuesta[] }
interface Datos {
  encuentro: { id: string; titulo: string; inicio: string | null; fin: string | null; codigo_vivo: string | null; vivo_abierto: boolean; curso_id: string; curso_titulo: string; slug: string };
  alumnos: Alumno[];
  consignas: Consigna[];
}

const RAPIDAS = [
  '¿Qué te llevás de este bloque para aplicar en tu trabajo?',
  'Probá el prompt en tu IA y pegá acá lo que te devolvió.',
  '¿Qué duda te quedó hasta acá?',
];

function NuevaConsigna({ moduloId, alCrear }: { moduloId: string; alCrear: () => void }) {
  const [tipo, setTipo] = useState<'texto' | 'opcion'>('texto');
  const [enunciado, setEnunciado] = useState('');
  const [opciones, setOpciones] = useState(['', '']);
  const [ocupado, setOcupado] = useState(false);

  async function lanzar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    try {
      await api(`/admin/modulos/${moduloId}/consignas`, { body: { tipo, enunciado, opciones: tipo === 'opcion' ? opciones : [] } });
      setEnunciado('');
      setOpciones(['', '']);
      toast.success('Consigna abierta: ya la ven en el celular.');
      alCrear();
    } catch (err) {
      toast.error(mensajeDe(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={lanzar} className="tarjeta space-y-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-black">Nueva consigna</h2>
        <div className="flex rounded-xl bg-muted p-1 text-sm font-bold">
          {(['texto', 'opcion'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTipo(t)} className={cn('rounded-lg px-3 py-1.5 transition-colors', tipo === t ? 'bg-card shadow-soft' : 'text-muted-foreground')}>
              {t === 'texto' ? 'Pregunta abierta' : 'Votación'}
            </button>
          ))}
        </div>
      </div>
      <textarea className="campo min-h-20" required placeholder="Ej.: ¿Qué tarea del estudio le darías primero a la IA?" value={enunciado} maxLength={600} onChange={(e) => setEnunciado(e.target.value)} />
      {tipo === 'texto' && (
        <div className="flex flex-wrap gap-2">
          {RAPIDAS.map((r) => <button key={r} type="button" onClick={() => setEnunciado(r)} className="rounded-full border px-3 py-1 text-xs font-semibold text-muted-foreground hover:border-accent hover:text-accent">{r}</button>)}
        </div>
      )}
      {tipo === 'opcion' && (
        <div className="space-y-2">
          {opciones.map((o, i) => (
            <div key={i} className="flex gap-2">
              <input className="campo" required placeholder={`Opción ${String.fromCharCode(65 + i)}`} value={o} maxLength={200} onChange={(e) => setOpciones(opciones.map((x, j) => (j === i ? e.target.value : x)))} />
              {opciones.length > 2 && <button type="button" className="btn-fantasma btn-chico" aria-label="Quitar opción" onClick={() => setOpciones(opciones.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></button>}
            </div>
          ))}
          {opciones.length < 6 && <button type="button" className="text-sm font-semibold text-accent" onClick={() => setOpciones([...opciones, ''])}>+ Agregar opción</button>}
        </div>
      )}
      <button className="btn-primario w-full" disabled={ocupado || enunciado.trim().length < 3}>{ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />} Abrir consigna</button>
      <p className="text-xs text-muted-foreground">Se abre una por vez: al abrir otra, la anterior se cierra. Las respuestas quedan guardadas.</p>
    </form>
  );
}

function TarjetaConsigna({ c, alCambiar }: { c: Consigna; alCambiar: () => void }) {
  async function accion(fn: () => Promise<unknown>) {
    try { await fn(); alCambiar(); } catch (e) { toast.error(mensajeDe(e)); }
  }
  const total = c.respuestas.length;
  return (
    <div className={cn('tarjeta p-5', c.abierta && 'ring-2 ring-accent')}>
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">
            {c.abierta ? <span className="text-accent">Abierta</span> : 'Cerrada'} · {c.tipo === 'opcion' ? 'Votación' : 'Pregunta abierta'} · {total} {total === 1 ? 'respuesta' : 'respuestas'}
          </p>
          <p className="mt-1 font-black leading-snug">{c.enunciado}</p>
        </div>
        <button className="btn-fantasma btn-chico" onClick={() => void accion(() => api(`/admin/consignas/${c.id}`, { metodo: 'PATCH', body: { abierta: !c.abierta } }))}>
          {c.abierta ? <><Lock className="h-3.5 w-3.5" /> Cerrar</> : <><LockOpen className="h-3.5 w-3.5" /> Reabrir</>}
        </button>
        <button className="btn-fantasma btn-chico" aria-label="Borrar consigna" onClick={() => { if (window.confirm('¿Borrar la consigna y sus respuestas? Se borran también de «Mis aportes» de los alumnos.')) void accion(() => api(`/admin/consignas/${c.id}`, { metodo: 'DELETE' })); }}><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
      {c.tipo === 'opcion' ? (
        <div className="mt-4 space-y-2">
          {c.opciones.map((o, i) => {
            const n = c.respuestas.filter((r) => r.opcion === i).length;
            const pct = total ? Math.round((n / total) * 100) : 0;
            return (
              <div key={i}>
                <div className="flex justify-between text-sm"><span className="font-semibold">{String.fromCharCode(65 + i)}. {o}</span><span className="text-muted-foreground">{n} · {pct}%</span></div>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-accent transition-all duration-500" style={{ width: `${pct}%` }} /></div>
              </div>
            );
          })}
        </div>
      ) : (
        <ul className="mt-4 max-h-96 space-y-2 overflow-y-auto">
          {c.respuestas.map((r, i) => (
            <li key={i} className="rounded-xl bg-muted/60 px-3.5 py-2.5 text-sm">
              <span className="font-bold">{r.nombre}</span>
              <p className="mt-0.5 whitespace-pre-line text-foreground/80">{r.texto}</p>
            </li>
          ))}
          {total === 0 && <li className="text-sm text-muted-foreground">Todavía no respondió nadie.</li>}
        </ul>
      )}
    </div>
  );
}

export default function ModoClase() {
  const { id = '' } = useParams();
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState('');
  const [grande, setGrande] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(() => api<Datos>(`/admin/modulos/${id}/vivo`).then((d) => { setDatos(d); setError(''); }).catch((e) => setError(mensajeDe(e))), [id]);
  useEffect(() => {
    void cargar();
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void cargar(); }, 4000);
    return () => window.clearInterval(t);
  }, [cargar]);
  useEffect(() => {
    if (!grande) return;
    const cerrar = (e: KeyboardEvent) => { if (e.key === 'Escape') setGrande(false); };
    window.addEventListener('keydown', cerrar);
    return () => window.removeEventListener('keydown', cerrar);
  }, [grande]);

  if (error && !datos) return <div className="container py-12"><Aviso>{error}</Aviso></div>;
  if (!datos) return <Cargando />;
  const { encuentro: e, alumnos, consignas } = datos;
  const presentes = alumnos.filter((a) => a.presente_desde).length;
  const enlace = e.codigo_vivo ? `${window.location.host}/vivo/${e.codigo_vivo}` : '';
  const qr = e.codigo_vivo ? `/api/admin/modulos/${e.id}/qr.svg?c=${e.codigo_vivo}` : '';
  const abierta = consignas.find((c) => c.abierta);

  async function abrir(abierto: boolean) {
    setOcupado(true);
    try { await api(`/admin/modulos/${e.id}/vivo`, { body: { abierto } }); await cargar(); } catch (err) { toast.error(mensajeDe(err)); } finally { setOcupado(false); }
  }
  async function marcar(a: Alumno, presente: boolean) {
    try { await api(`/admin/modulos/${e.id}/asistencia`, { body: { usuario_id: a.id, presente } }); await cargar(); } catch (err) { toast.error(mensajeDe(err)); }
  }

  return (
    <div className="container max-w-6xl space-y-6 py-8">
      <div>
        <Link to={`/admin/cursos/${e.curso_id}`} className="inline-flex items-center gap-1.5 text-sm font-bold text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> {e.curso_titulo}</Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="pildora">Modo clase</span>
            <h1 className="mt-3 text-3xl font-black leading-tight">{e.titulo}</h1>
            <p className="mt-1 font-semibold text-muted-foreground">{horario(e)}</p>
          </div>
          {e.vivo_abierto
            ? <button className="btn-secundario" disabled={ocupado} onClick={() => { if (window.confirm('¿Cerrar la asistencia? Nadie más va a poder dar el presente ni responder.')) void abrir(false); }}><Lock className="h-4 w-4" /> Cerrar la asistencia</button>
            : <button className="btn-primario" disabled={ocupado} onClick={() => void abrir(true)}>{ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockOpen className="h-4 w-4" />} Abrir la asistencia</button>}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        <div className="space-y-6">
          <div className="tarjeta p-5 text-center">
            {e.codigo_vivo ? (
              <>
                <img src={qr} alt={`QR para entrar a ${enlace}`} className="mx-auto aspect-square w-full max-w-[16rem] rounded-xl" />
                <p className="mt-3 font-mono text-3xl font-black tracking-[0.3em]">{e.codigo_vivo}</p>
                <p className="mt-1 text-xs text-muted-foreground">{enlace}</p>
                <p className={cn('mt-3 text-sm font-bold', e.vivo_abierto ? 'text-emerald-700' : 'text-muted-foreground')}>{e.vivo_abierto ? 'Abierto: están dando el presente' : 'Cerrado: el código no marca asistencia'}</p>
                <button className="btn-acento mt-4 w-full" onClick={() => setGrande(true)}><Expand className="h-4 w-4" /> Mostrar para compartir en Zoom</button>
              </>
            ) : (
              <p className="py-6 text-sm text-muted-foreground">Abrí la asistencia para generar el QR y el código de este encuentro. Conviene hacerlo al empezar la clase.</p>
            )}
          </div>

          <div className="tarjeta p-5">
            <h2 className="flex items-center gap-2 font-black"><Users className="h-4 w-4 text-accent" /> Presentes: {presentes} de {alumnos.length}</h2>
            <ul className="mt-3 max-h-[28rem] space-y-1 overflow-y-auto">
              {alumnos.map((a) => (
                <li key={a.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-muted/60">
                    <input type="checkbox" checked={!!a.presente_desde} onChange={(ev) => void marcar(a, ev.target.checked)} />
                    <span className="flex-1">{a.nombre} {a.apellido}</span>
                    {a.origen === 'manual' && <span className="text-xs text-muted-foreground">a mano</span>}
                  </label>
                </li>
              ))}
              {alumnos.length === 0 && <li className="text-sm text-muted-foreground">Todavía no hay inscriptos.</li>}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">Quien no pueda escanear, lo marcás acá.</p>
          </div>
        </div>

        <div className="space-y-4">
          {e.vivo_abierto ? <NuevaConsigna moduloId={e.id} alCrear={() => void cargar()} /> : <Aviso tipo="info">Para lanzar consignas, primero abrí la asistencia.</Aviso>}
          {consignas.map((c) => <TarjetaConsigna key={c.id} c={c} alCambiar={() => void cargar()} />)}
        </div>
      </div>

      {grande && e.codigo_vivo && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-white p-8 text-center text-[#01101E]">
          <button className="absolute right-6 top-6 rounded-lg p-2 hover:bg-black/5" onClick={() => setGrande(false)} aria-label="Cerrar"><X className="h-6 w-6" /></button>
          <p className="text-2xl font-black md:text-4xl">Escaneá y das el presente</p>
          <img src={qr} alt="" className="aspect-square w-[min(60vh,80vw)]" />
          <p className="text-lg font-semibold">o entrá a <span className="font-black">{enlace}</span></p>
          <p className="font-mono text-5xl font-black tracking-[0.35em] md:text-7xl">{e.codigo_vivo}</p>
          {abierta && <p className="flex max-w-3xl items-center gap-2 text-lg font-bold text-[#4c93b5]"><CheckCircle2 className="h-5 w-5 shrink-0" /> Consigna abierta: {abierta.enunciado}</p>}
          <p className="text-sm text-black/50">{presentes} presentes · Esc para volver</p>
        </div>
      )}
    </div>
  );
}

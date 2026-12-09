// Test de nivelación: preguntas de perfil (a qué se dedica, qué IA usa, para qué). No hay respuestas correctas:
// con lo que contesta cada alumno se prepara el encuentro en vivo. No cuenta para el certificado.

import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, ChevronRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { Aviso, Cargando, useDatos } from '@/components/ui';
import { cn } from '@/lib/util';
import { diaHasta } from '@/components/vivo';

interface Pregunta { id: string; enunciado: string; opciones: string[]; multiple: boolean; con_otro: boolean }
interface Respuesta { opciones: number[]; otro: string | null }
type Respuestas = Record<string, Respuesta>;
interface Datos {
  curso: { titulo: string; slug: string };
  preguntas: Pregunta[];
  respuestas: Respuestas | null;
  respondido_at: string | null;
  hasta: string | null;
}

const respondida = (r: Respuesta | undefined) => Boolean(r && (r.opciones.length > 0 || (r.otro !== null && r.otro.trim() !== '')));

export default function Nivelacion() {
  const { slug = '' } = useParams();
  const { datos, error, recargar } = useDatos(() => api<Datos>(`/aprender/${slug}/nivelacion`), [slug]);
  const [respuestas, setRespuestas] = useState<Respuestas | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);

  if (error) return <div className="container max-w-2xl py-12"><Aviso>{error}</Aviso></div>;
  if (!datos) return <Cargando />;

  const editando = respuestas !== null;
  const r = respuestas ?? {};
  const faltan = datos.preguntas.filter((p) => !respondida(r[p.id])).length;
  const yaRespondio = Boolean(datos.respuestas) && !editando;

  function elegir(p: Pregunta, j: number) {
    const actual = r[p.id] ?? { opciones: [], otro: null };
    const opciones = p.multiple
      ? (actual.opciones.includes(j) ? actual.opciones.filter((x) => x !== j) : [...actual.opciones, j])
      : [j];
    setRespuestas({ ...r, [p.id]: { opciones, otro: p.multiple ? actual.otro : null } });
  }
  function alternarOtro(p: Pregunta) {
    const actual = r[p.id] ?? { opciones: [], otro: null };
    const otro = actual.otro === null ? '' : null;
    setRespuestas({ ...r, [p.id]: { opciones: p.multiple ? actual.opciones : [], otro } });
  }

  async function enviar() {
    setEnviando(true);
    try {
      await api(`/aprender/${slug}/nivelacion`, { body: { respuestas: r } });
      setRespuestas(null);
      setListo(true);
      recargar();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      toast.error(mensajeDe(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="container max-w-2xl py-10 md:py-14">
      <Link to={`/aprender/${slug}`} className="text-sm font-bold text-accent hover:underline">← {datos.curso.titulo}</Link>
      <h1 className="mt-3 text-3xl font-black leading-tight md:text-4xl">Test de nivelación</h1>

      {datos.preguntas.length === 0 ? (
        <Aviso tipo="info" className="mt-6">Este curso todavía no tiene test de nivelación.</Aviso>
      ) : yaRespondio ? (
        <div className="tarjeta mt-6 p-6">
          <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-exito"><CheckCircle2 className="h-4 w-4" /> {listo ? 'Respuestas enviadas' : 'Ya lo respondiste'}</p>
          <p className="mt-2 text-2xl font-black leading-tight">Gracias. Con esto preparamos la clase.</p>
          <p className="mt-2 leading-relaxed text-foreground/80">Si algo cambia antes del encuentro, podés actualizar tus respuestas.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link to={`/aprender/${slug}`} className="btn-primario">Ir al aula <ChevronRight className="h-4 w-4" /></Link>
            <button type="button" className="btn-secundario" onClick={() => { setListo(false); setRespuestas(datos.respuestas ?? {}); }}>Cambiar mis respuestas</button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-2 text-foreground/70">
            {datos.preguntas.length} preguntas, unos 3 minutos. No hay respuestas correctas: nos sirve para saber a qué se dedica el grupo y cómo usa hoy la IA, y preparar la clase con eso.
            {datos.hasta && <> Completalo hasta el <strong className="text-foreground">{diaHasta(datos.hasta)}</strong>.</>}
          </p>
          <ol className="mt-6 space-y-4">
            {datos.preguntas.map((p, i) => {
              const actual = r[p.id];
              return (
                <li key={p.id} className="tarjeta p-5">
                  <p className="font-bold leading-snug">{i + 1}. {p.enunciado}</p>
                  {p.multiple && <p className="mt-1 text-xs font-semibold text-muted-foreground">Podés marcar varias.</p>}
                  <div className="mt-3 space-y-2">
                    {p.opciones.map((o, j) => {
                      const marcada = Boolean(actual?.opciones.includes(j));
                      return (
                        <label key={j} className={cn('flex cursor-pointer items-start gap-3 rounded-xl border-2 px-4 py-3 text-sm transition-colors', marcada ? 'border-accent bg-accent/5' : 'border-foreground/10 hover:border-accent/40')}>
                          <input type={p.multiple ? 'checkbox' : 'radio'} name={p.id} className="mt-0.5 accent-[hsl(var(--accent))]" checked={marcada} onChange={() => elegir(p, j)} />
                          <span>{o}</span>
                        </label>
                      );
                    })}
                    {p.con_otro && (
                      <div className={cn('rounded-xl border-2 px-4 py-3 text-sm transition-colors', actual?.otro != null ? 'border-accent bg-accent/5' : 'border-foreground/10 hover:border-accent/40')}>
                        <label className="flex cursor-pointer items-start gap-3">
                          <input type={p.multiple ? 'checkbox' : 'radio'} name={p.id} className="mt-0.5 accent-[hsl(var(--accent))]" checked={actual?.otro != null} onChange={() => alternarOtro(p)} />
                          <span>Otro</span>
                        </label>
                        {actual?.otro != null && (
                          <input autoFocus className="campo mt-2" maxLength={300} placeholder="¿Cuál?" value={actual.otro}
                            onChange={(e) => setRespuestas({ ...r, [p.id]: { ...actual, otro: e.target.value } })} />
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          <button type="button" className="btn-primario mt-6 w-full" disabled={enviando || faltan > 0} onClick={() => void enviar()}>
            {enviando && <Loader2 className="h-4 w-4 animate-spin" />} {faltan > 0 ? `Te ${faltan === 1 ? 'falta 1 pregunta' : `faltan ${faltan} preguntas`}` : 'Enviar respuestas'}
          </button>
          {editando && datos.respuestas && <button type="button" className="btn-fantasma mt-2 w-full" onClick={() => setRespuestas(null)}>Cancelar</button>}
        </>
      )}
    </div>
  );
}

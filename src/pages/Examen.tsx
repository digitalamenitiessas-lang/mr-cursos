import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Award, CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { api, mensajeDe } from '@/lib/api';
import { Aviso, Cargando, Sello } from '@/components/ui';
import { cn } from '@/lib/util';

interface Pregunta { id: string; enunciado: string; opciones: string[] }
interface Resultado {
  nota: number; aprobado: boolean; nota_minima: number; aciertos: number; total: number; certificado: string | null;
  detalle: Array<{ pregunta_id: string; acertada: boolean; correcta?: number; explicacion?: string }>;
}

export default function Examen() {
  const { slug = '' } = useParams();
  const [fase, setFase] = useState<'inicio' | 'rindiendo' | 'resultado'>('inicio');
  const [info, setInfo] = useState<{ titulo: string; nota_minima: number; mejor: number | null; aprobado: boolean; certificado: string | null } | null>(null);
  const [intento, setIntento] = useState<{ id: string; preguntas: Pregunta[] } | null>(null);
  const [respuestas, setRespuestas] = useState<Record<string, number>>({});
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api(`/aprender/${slug}`)
      .then((d) => setInfo({ titulo: d.curso.titulo, nota_minima: d.curso.nota_minima, mejor: d.examen?.mejor_nota ?? null, aprobado: d.examen?.aprobado ?? false, certificado: d.certificado }))
      .catch((e) => setError(mensajeDe(e)));
  }, [slug]);

  // Evita perder el examen por cerrar la pestaña sin querer.
  useEffect(() => {
    if (fase !== 'rindiendo') return;
    const avisar = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [fase]);

  async function iniciar() {
    setOcupado(true);
    setError(null);
    try {
      const d = await api(`/aprender/${slug}/examen/iniciar`, { metodo: 'POST' });
      setIntento({ id: d.intento_id, preguntas: d.preguntas });
      setRespuestas({});
      setResultado(null);
      setFase('rindiendo');
      window.scrollTo(0, 0);
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  }

  async function entregar() {
    if (!intento) return;
    setOcupado(true);
    setError(null);
    try {
      setResultado(await api<Resultado>(`/examen/${intento.id}/entregar`, { body: { respuestas } }));
      setFase('resultado');
      window.scrollTo(0, 0);
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  }

  if (!info && !error) return <Cargando />;
  const respondidas = intento ? intento.preguntas.filter((p) => respuestas[p.id] !== undefined).length : 0;

  return (
    <div className="container max-w-3xl py-10">
      <p className="text-sm text-muted-foreground"><Link to={`/aprender/${slug}`} className="hover:text-foreground">← Volver al curso</Link></p>
      <h1 className="mt-3 text-4xl font-black leading-tight md:text-5xl">Examen <span className="texto-degrade-claro">final.</span></h1>
      {info && <p className="mt-1 text-muted-foreground">{info.titulo}</p>}
      {error && <Aviso className="mt-6">{error}</Aviso>}

      {fase === 'inicio' && info && (
        <div className="tarjeta mt-8 animate-fade-in-up space-y-5 p-8">
          {info.aprobado && <Aviso tipo="exito">Ya aprobaste este examen{info.mejor !== null ? ` con ${info.mejor}/100` : ''}. Podés rendirlo de nuevo para practicar; tu certificado no cambia.</Aviso>}
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
            <li>Preguntas de opción múltiple, con una sola respuesta correcta.</li>
            <li>Se aprueba con <strong className="text-foreground">{info.nota_minima}/100</strong>.</li>
            <li>Tenés hasta 3 intentos por día. Las preguntas pueden cambiar entre un intento y otro.</li>
            <li>Una vez iniciado, completalo sin cerrar la página.</li>
          </ul>
          <button onClick={iniciar} disabled={ocupado} className="btn-primario">{ocupado && <Loader2 className="h-4 w-4 animate-spin" />} Comenzar el examen</button>
        </div>
      )}

      {fase === 'rindiendo' && intento && (
        <div className="mt-6 space-y-5">
          {intento.preguntas.map((p, i) => (
            <fieldset key={p.id} className="tarjeta animate-fade-in-up p-6" style={{ animationDelay: `${Math.min(i, 8) * 70}ms` }}>
              <legend className="float-left mb-3 w-full font-semibold leading-snug"><span className="text-accent">{i + 1}.</span> {p.enunciado}</legend>
              <div className="clear-both space-y-2">
                {p.opciones.map((o, j) => (
                  <label key={j} className={cn('flex cursor-pointer items-start gap-3 rounded-xl border-2 px-4 py-3 text-sm font-medium transition-all duration-300', respuestas[p.id] === j ? 'scale-[1.01] border-accent bg-accent/10 shadow-soft' : 'border-foreground/10 hover:border-accent/40')}>
                    <input type="radio" name={p.id} className="mt-0.5 accent-[hsl(var(--accent))]" checked={respuestas[p.id] === j} onChange={() => setRespuestas({ ...respuestas, [p.id]: j })} />
                    <span>{o}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <div className="tarjeta sticky bottom-4 flex items-center justify-between gap-4 p-4 shadow-medium">
            <span className="text-sm text-muted-foreground">Respondiste {respondidas} de {intento.preguntas.length}</span>
            <button onClick={entregar} disabled={ocupado || respondidas < intento.preguntas.length} className="btn-primario">
              {ocupado && <Loader2 className="h-4 w-4 animate-spin" />} Entregar examen
            </button>
          </div>
        </div>
      )}

      {fase === 'resultado' && resultado && intento && (
        <div className="mt-6 space-y-5">
          <div className={cn('animate-fade-in-up rounded-4xl border-2 bg-card p-10 text-center shadow-strong', resultado.aprobado ? 'border-exito/40' : 'border-destructive/30')}>
            <Sello tipo={resultado.aprobado ? 'exito' : 'error'} />
            <p className="mt-5 text-6xl font-black">{resultado.nota}<span className="text-xl text-muted-foreground">/100</span></p>
            <h2 className="mt-1 text-lg font-bold">{resultado.aprobado ? '¡Aprobaste!' : 'Esta vez no alcanzó'}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {resultado.aciertos} respuestas correctas de {resultado.total}. {resultado.aprobado ? '' : `Se aprueba con ${resultado.nota_minima}. Repasá las clases y volvé a intentarlo.`}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {resultado.certificado && <a href={`/api/certificados/${resultado.certificado}/pdf`} target="_blank" rel="noopener noreferrer" className="btn-primario"><Award className="h-4 w-4" /> Ver mi certificado</a>}
              {!resultado.aprobado && <button onClick={iniciar} disabled={ocupado} className="btn-primario">Intentar de nuevo</button>}
              <Link to={`/aprender/${slug}`} className="btn-secundario">Volver al curso</Link>
            </div>
          </div>

          {intento.preguntas.map((p, i) => {
            const d = resultado.detalle.find((x) => x.pregunta_id === p.id);
            if (!d) return null;
            return (
              <div key={p.id} className="tarjeta p-5">
                <p className="flex items-start gap-2 font-semibold leading-snug">
                  {d.acertada ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-exito" /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />}
                  <span>{i + 1}. {p.enunciado}</span>
                </p>
                <p className="mt-2 pl-7 text-sm text-muted-foreground">Tu respuesta: {p.opciones[respuestas[p.id]] ?? '—'}</p>
                {d.correcta !== undefined && !d.acertada && <p className="mt-1 pl-7 text-sm">Correcta: <strong>{p.opciones[d.correcta]}</strong></p>}
                {d.explicacion && <p className="mt-1 pl-7 text-sm text-muted-foreground">{d.explicacion}</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

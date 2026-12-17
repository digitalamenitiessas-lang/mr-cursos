// Lo que abre el QR del encuentro en el celular: da el presente y muestra la consigna abierta para responder.

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Loader2, Radio, Send } from 'lucide-react';
import { toast } from 'sonner';
import { api, ErrorApi, mensajeDe } from '@/lib/api';
import { Aviso, Cargando } from '@/components/ui';
import { cn } from '@/lib/util';
import { ListaPasos, PasoAhora, type Paso } from '@/components/pasos';
import { ContextoCurso } from '@/components/caja';

interface Consigna { id: string; tipo: 'texto' | 'opcion'; enunciado: string; opciones: string[]; mi_texto: string | null; mi_opcion: number | null }
interface Estado {
  encuentro: { titulo: string; abierto: boolean };
  curso: { titulo: string; slug: string };
  presente: boolean;
  consigna: Consigna | null;
  certificado: string | null;
  pasos: Paso[];
  paso_actual: string | null;
  hechos: string[];
}

function Responder({ consigna, alResponder }: { consigna: Consigna; alResponder: () => void }) {
  const respondida = consigna.tipo === 'texto' ? consigna.mi_texto != null : consigna.mi_opcion != null;
  const [editando, setEditando] = useState(!respondida);
  const [texto, setTexto] = useState(consigna.mi_texto ?? '');
  const [enviando, setEnviando] = useState(false);

  async function enviar(cuerpo: { texto?: string; opcion?: number }) {
    setEnviando(true);
    try {
      await api(`/vivo/consignas/${consigna.id}/responder`, { body: cuerpo });
      toast.success('Respuesta enviada.');
      setEditando(false);
      alResponder();
    } catch (e) {
      toast.error(mensajeDe(e));
    } finally {
      setEnviando(false);
    }
  }

  if (consigna.tipo === 'opcion') {
    return (
      <div className="mt-4 space-y-2">
        {consigna.opciones.map((o, i) => (
          <button key={i} type="button" disabled={enviando} onClick={() => void enviar({ opcion: i })}
            className={cn('flex w-full items-center gap-3 rounded-2xl border-2 px-4 py-3.5 text-left font-semibold transition-colors',
              consigna.mi_opcion === i ? 'border-accent bg-accent/10' : 'border-foreground/10 bg-card hover:border-accent/50')}>
            <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-xs font-black', consigna.mi_opcion === i ? 'border-accent bg-accent text-white' : 'border-foreground/25')}>{String.fromCharCode(65 + i)}</span>
            {o}
          </button>
        ))}
        {consigna.mi_opcion != null && <p className="text-center text-xs text-muted-foreground">Podés cambiar tu voto mientras la consigna siga abierta.</p>}
      </div>
    );
  }
  if (!editando) {
    return (
      <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
        <p className="text-xs font-black uppercase tracking-widest text-emerald-700">Tu respuesta</p>
        <p className="mt-1.5 whitespace-pre-line text-sm">{consigna.mi_texto}</p>
        <button type="button" className="mt-3 text-sm font-bold text-accent" onClick={() => setEditando(true)}>Cambiar mi respuesta</button>
      </div>
    );
  }
  return (
    <form className="mt-4 space-y-3" onSubmit={(e: FormEvent) => { e.preventDefault(); if (texto.trim()) void enviar({ texto: texto.trim() }); }}>
      <textarea className="campo min-h-32" placeholder="Escribí tu respuesta…" maxLength={3000} value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus />
      <button className="btn-primario w-full" disabled={enviando || !texto.trim()}>{enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar</button>
    </form>
  );
}

export default function Vivo() {
  const { codigo = '' } = useParams();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [error, setError] = useState<ErrorApi | Error | null>(null);
  const avisado = useRef(false);

  const actualizar = useCallback(async () => {
    try {
      const d = await api<Estado>(`/vivo/${encodeURIComponent(codigo)}`, { metodo: 'POST' });
      setEstado(d);
      setError(null);
      if (d.certificado && !avisado.current) { avisado.current = true; toast.success('¡Completaste el curso! Tu certificado ya está en el aula.'); }
    } catch (e) {
      setError(e as Error);
    }
  }, [codigo]);

  useEffect(() => {
    void actualizar();
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void actualizar(); }, 6000);
    return () => window.clearInterval(t);
  }, [actualizar]);

  const hechos = new Set(estado?.hechos ?? []);
  async function marcar(pasoId: string, hecho: boolean) {
    setEstado((e) => e && { ...e, hechos: hecho ? [...e.hechos, pasoId] : e.hechos.filter((x) => x !== pasoId) });
    try { await api(`/pasos/${pasoId}/hecho`, { body: { hecho } }); } catch (e) { toast.error(mensajeDe(e)); void actualizar(); }
  }

  if (error && !estado) {
    const sinInscripcion = error instanceof ErrorApi && error.codigo === 'sin_inscripcion';
    return (
      <div className="container max-w-lg py-12">
        <Aviso>{error.message}</Aviso>
        {sinInscripcion ? <Link to="/mis-cursos" className="btn-primario mt-4">Ver mis cursos</Link> : <Link to="/mis-cursos" className="btn-secundario mt-4">Volver</Link>}
      </div>
    );
  }
  if (!estado) return <Cargando />;

  return (
    <ContextoCurso.Provider value={estado.curso.slug}>
    <div className="container max-w-lg py-8 md:py-12">
      <p className="text-xs font-black uppercase tracking-widest text-accent">{estado.curso.titulo}</p>
      <h1 className="mt-1 text-2xl font-black leading-tight">{estado.encuentro.titulo}</h1>

      {estado.presente
        ? <div className="mt-5 flex items-center gap-3 rounded-2xl bg-emerald-500/10 px-4 py-3.5 font-bold text-emerald-800"><CheckCircle2 className="h-6 w-6 shrink-0" /> Listo, diste el presente.</div>
        : !estado.encuentro.abierto && <div className="mt-5 rounded-2xl bg-muted px-4 py-3.5 text-sm font-semibold text-muted-foreground">La asistencia de este encuentro todavía no está abierta. Dejá esta página abierta: se actualiza sola.</div>}

      {estado.consigna && (
        <section className="tarjeta mt-5 p-5 ring-2 ring-accent">
          <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-accent"><Radio className="h-3.5 w-3.5" /> Consigna de la clase</p>
          <p className="mt-2 text-lg font-black leading-snug">{estado.consigna.enunciado}</p>
          <Responder key={estado.consigna.id} consigna={estado.consigna} alResponder={() => void actualizar()} />
        </section>
      )}

      <PasoAhora pasos={estado.pasos} actual={estado.paso_actual} hechos={hechos} alMarcar={marcar} className="mt-5" />

      {!estado.consigna && (
        <p className="mt-5 rounded-2xl bg-muted px-4 py-3.5 text-sm text-muted-foreground">
          Cuando el docente abra una consigna, aparece acá sola. Lo que respondas queda guardado en tu aula, en «Mis aportes».
        </p>
      )}

      {estado.pasos.length > 0 && (
        <section className="mt-6">
          <h2 className="text-xs font-black uppercase tracking-widest text-muted-foreground">Paso a paso de este encuentro</h2>
          <p className="mt-1 text-xs text-muted-foreground">Conviene seguirlo en la computadora, donde tenés abierta tu IA: está en el aula del curso.</p>
          <ListaPasos pasos={estado.pasos} actual={estado.paso_actual} abrirActual={false} hechos={hechos} alMarcar={marcar} className="mt-3" />
        </section>
      )}

      <Link to={`/aprender/${estado.curso.slug}`} className="btn-secundario mt-6 w-full">Ir al aula del curso</Link>
    </div>
    </ContextoCurso.Provider>
  );
}

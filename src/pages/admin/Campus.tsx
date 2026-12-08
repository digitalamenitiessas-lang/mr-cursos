// Panel: preguntas de los alumnos en las clases, opiniones de los cursos y avisos de cada curso.

import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Mail, Megaphone, Send, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { Aviso, Campo, Cargando, Texto, Vacio, useDatos } from '@/components/ui';
import { cn, fechaCorta } from '@/lib/util';
import { Estrellas } from '@/components/alumno';

interface PreguntaAdmin {
  id: string; texto: string; respuesta: string | null; oculta: boolean; created_at: string; clase_id: string;
  clase: string; curso: string; slug: string; nombre: string; apellido: string; email: string;
}

function Respuesta({ p, alResponder }: { p: PreguntaAdmin; alResponder: () => void }) {
  const { capacidades } = useSesion();
  const [texto, setTexto] = useState(p.respuesta ?? '');
  const [ocupado, setOcupado] = useState<'enviar' | 'ia' | 'ocultar' | null>(null);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setOcupado('enviar');
    try {
      await api(`/admin/preguntas-clase/${p.id}/responder`, { body: { respuesta: texto } });
      toast.success('Respuesta publicada. Le avisamos al alumno por mail.');
      alResponder();
    } catch (err) { toast.error(mensajeDe(err)); } finally { setOcupado(null); }
  }

  async function proponer() {
    setOcupado('ia');
    try {
      const d = await api<{ respuesta: string }>(`/admin/preguntas-clase/${p.id}/proponer`, { metodo: 'POST' });
      setTexto(d.respuesta);
    } catch (err) { toast.error(mensajeDe(err)); } finally { setOcupado(null); }
  }

  async function ocultar() {
    if (!window.confirm('¿Ocultar esta pregunta? Solo la va a seguir viendo quien la hizo.')) return;
    setOcupado('ocultar');
    try { await api(`/admin/preguntas-clase/${p.id}/ocultar`, { body: { oculta: true } }); alResponder(); }
    catch (err) { toast.error(mensajeDe(err)); } finally { setOcupado(null); }
  }

  return (
    <form onSubmit={enviar} className="mt-4 space-y-2">
      <textarea className="campo min-h-28" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Tu respuesta (la ven todos los inscriptos del curso)…" aria-label="Respuesta" />
      <div className="flex flex-wrap gap-2">
        <button className="btn-primario btn-chico" disabled={!!ocupado || texto.trim().length < 2}>{ocupado === 'enviar' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Responder</button>
        {capacidades.ia && <button type="button" className="btn-secundario btn-chico" onClick={proponer} disabled={!!ocupado}>{ocupado === 'ia' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Proponer con IA</button>}
        <button type="button" className="btn-fantasma btn-chico" onClick={ocultar} disabled={!!ocupado}><EyeOff className="h-3.5 w-3.5" /> Ocultar</button>
      </div>
    </form>
  );
}

export function PreguntasAdmin() {
  const [todas, setTodas] = useState(false);
  const { datos, error, recargar } = useDatos(() => api<{ preguntas: PreguntaAdmin[] }>(`/admin/preguntas-clase${todas ? '?todas=1' : ''}`), [todas]);
  if (error) return <Aviso>{error}</Aviso>;
  if (!datos) return <Cargando />;
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button className={cn('btn-chico', todas ? 'btn-fantasma' : 'btn-primario')} onClick={() => setTodas(false)}>Sin responder</button>
        <button className={cn('btn-chico', todas ? 'btn-primario' : 'btn-fantasma')} onClick={() => setTodas(true)}>Todas</button>
      </div>
      {datos.preguntas.length === 0 && <Vacio titulo={todas ? 'Todavía no hay preguntas.' : 'Estás al día: no hay preguntas sin responder.'} />}
      {datos.preguntas.map((p) => (
        <article key={p.id} className={cn('rounded-3xl border bg-card p-5 shadow-soft', p.oculta && 'opacity-60')}>
          <p className="text-xs font-bold text-muted-foreground">
            {p.nombre} {p.apellido} · {p.email} · {fechaCorta(p.created_at)}
          </p>
          <p className="mt-0.5 text-xs font-semibold text-accent">
            <Link to={`/aprender/${p.slug}/clase/${p.clase_id}`} className="hover:underline">{p.curso} › {p.clase}</Link>
            {p.oculta && ' · oculta'}
          </p>
          <Texto className="mt-3 text-sm">{p.texto}</Texto>
          {p.respuesta && todas
            ? <div className="mt-3 border-l-2 border-accent pl-3"><Texto className="text-sm text-muted-foreground">{p.respuesta}</Texto></div>
            : <Respuesta p={p} alResponder={recargar} />}
        </article>
      ))}
    </div>
  );
}

interface AvisoAdmin { id: string; titulo: string; texto: string; enviados: number; created_at: string }

export function AvisosCurso({ cursoId }: { cursoId: string }) {
  const { datos, error, recargar } = useDatos(() => api<{ avisos: AvisoAdmin[] }>(`/admin/cursos/${cursoId}/avisos`), [cursoId]);
  const [f, setF] = useState({ titulo: '', texto: '', mail: true });
  const [enviando, setEnviando] = useState(false);

  async function publicar(e: FormEvent) {
    e.preventDefault();
    if (f.mail && !window.confirm('Se publica en el aula y se manda por mail a todos los inscriptos. ¿Seguimos?')) return;
    setEnviando(true);
    try {
      const d = await api<{ enviados: number; total: number }>(`/admin/cursos/${cursoId}/avisos`, { body: f });
      toast.success(f.mail ? `Aviso publicado y enviado a ${d.enviados} de ${d.total} inscriptos.` : 'Aviso publicado en el aula.');
      setF({ titulo: '', texto: '', mail: true });
      recargar();
    } catch (err) { toast.error(mensajeDe(err)); } finally { setEnviando(false); }
  }

  async function borrar(a: AvisoAdmin) {
    if (!window.confirm(`¿Sacar el aviso «${a.titulo}» del aula? (Los mails ya enviados no se pueden recuperar.)`)) return;
    try { await api(`/admin/avisos/${a.id}`, { metodo: 'DELETE' }); recargar(); } catch (err) { toast.error(mensajeDe(err)); }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={publicar} className="space-y-4 rounded-3xl border bg-card p-6 shadow-soft">
        <p className="flex items-center gap-2 font-black"><Megaphone className="h-4 w-4 text-accent" /> Aviso nuevo para los inscriptos</p>
        <Campo rotulo="Título"><input className="campo" required minLength={3} maxLength={140} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Ya está la clase 3" /></Campo>
        <Campo rotulo="Texto"><textarea className="campo min-h-28" required minLength={5} maxLength={5000} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} /></Campo>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={f.mail} onChange={(e) => setF({ ...f, mail: e.target.checked })} /> <Mail className="h-4 w-4 text-accent" /> Mandarlo también por mail
        </label>
        <button className="btn-primario" disabled={enviando}>{enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Publicar aviso</button>
      </form>
      {error && <Aviso>{error}</Aviso>}
      {!datos ? <Cargando /> : datos.avisos.length === 0 ? <Vacio titulo="Todavía no publicaste avisos en este curso." /> : (
        <div className="space-y-3">
          {datos.avisos.map((a) => (
            <article key={a.id} className="rounded-2xl border bg-card p-5">
              <div className="flex items-start gap-3">
                <div className="flex-1">
                  <p className="text-xs font-bold text-muted-foreground">{fechaCorta(a.created_at)}{a.enviados ? ` · enviado por mail a ${a.enviados}` : ' · solo en el aula'}</p>
                  <p className="font-black">{a.titulo}</p>
                  <Texto className="mt-1 text-sm text-muted-foreground">{a.texto}</Texto>
                </div>
                <button className="btn-fantasma btn-chico" onClick={() => void borrar(a)} aria-label="Sacar aviso"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

interface OpinionAdmin { id: string; estrellas: number; texto: string; oculta: boolean; created_at: string; nombre: string; apellido: string; email: string; curso: string; slug: string }

/** Opiniones de los alumnos: se publican solas en la página del curso; desde acá se ocultan. */
export function OpinionesAdmin() {
  const { datos, error, recargar } = useDatos(() => api<{ opiniones: OpinionAdmin[] }>('/admin/opiniones'));
  if (error) return <Aviso>{error}</Aviso>;
  if (!datos) return <Cargando />;
  async function alternar(o: OpinionAdmin) {
    try { await api(`/admin/opiniones/${o.id}/ocultar`, { body: { oculta: !o.oculta } }); recargar(); } catch (err) { toast.error(mensajeDe(err)); }
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Las opiniones con texto salen en la página de cada curso con el nombre y la inicial del apellido. Ocultá las que no correspondan.</p>
      {datos.opiniones.length === 0 && <Vacio titulo="Todavía no hay opiniones. Se piden en el aula cuando el alumno va por la mitad del curso." />}
      {datos.opiniones.map((o) => (
        <article key={o.id} className={cn('rounded-3xl border bg-card p-5 shadow-soft', o.oculta && 'opacity-60')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-muted-foreground">{o.nombre} {o.apellido} · {o.email} · {fechaCorta(o.created_at)}{o.oculta && ' · oculta'}</p>
            <button type="button" className="btn-fantasma btn-chico" onClick={() => void alternar(o)}>{o.oculta ? <><Eye className="h-3.5 w-3.5" /> Mostrar</> : <><EyeOff className="h-3.5 w-3.5" /> Ocultar</>}</button>
          </div>
          <p className="mt-0.5 text-xs font-semibold text-accent"><Link to={`/cursos/${o.slug}`} className="hover:underline">{o.curso}</Link></p>
          <div className="mt-2"><Estrellas valor={o.estrellas} /></div>
          {o.texto ? <Texto className="mt-2 text-sm">{o.texto}</Texto> : <p className="mt-2 text-xs text-muted-foreground">Sin texto (solo estrellas).</p>}
        </article>
      ))}
    </div>
  );
}

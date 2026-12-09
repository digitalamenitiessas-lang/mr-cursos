// Mailing: escribirle a un público elegido, con vista previa de cuántos lo reciben y un envío de prueba.

import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Mail, Send } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { Aviso, Campo, useDatos } from '@/components/ui';
import { cn, fechaCorta } from '@/lib/util';
import { Tabla } from './Admin';

const PUBLICOS = [
  { id: 'curso', texto: 'Inscriptos de un curso', ayuda: 'Comunicación del curso: le llega a todos los inscriptos.', curso: 'obligatorio' },
  { id: 'pendientes', texto: 'Empezaron a pagar y no terminaron', ayuda: 'Iniciaron el pago y no se inscribieron. Podés elegir un curso o todos.', curso: 'opcional' },
  { id: 'alumnos', texto: 'Todos los alumnos', ayuda: 'Quien tiene al menos una inscripción activa.', curso: 'no' },
  { id: 'registrados', texto: 'Todos los registrados', ayuda: 'Cualquier cuenta de la plataforma.', curso: 'no' },
] as const;
type Publico = (typeof PUBLICOS)[number]['id'];

interface Envio { id: string; publico: Publico; asunto: string; total: number; enviados: number; terminado: boolean; created_at: string; curso: string | null }

export default function Mailing() {
  const cursos = useDatos(() => api<{ cursos: { id: string; titulo: string }[] }>('/admin/cursos'));
  const historial = useDatos(() => api<{ mailings: Envio[] }>('/admin/mailing'));
  const [publico, setPublico] = useState<Publico>('curso');
  const [cursoId, setCursoId] = useState('');
  const [asunto, setAsunto] = useState('');
  const [texto, setTexto] = useState('');
  const [alcance, setAlcance] = useState<{ total: number; muestra: string[] } | null>(null);
  const [ocupado, setOcupado] = useState<'prueba' | 'envio' | null>(null);
  const def = PUBLICOS.find((p) => p.id === publico)!;
  const falta = def.curso === 'obligatorio' && !cursoId;

  useEffect(() => {
    setAlcance(null);
    if (falta) return;
    const params = new URLSearchParams({ publico, ...(cursoId && def.curso !== 'no' ? { curso_id: cursoId } : {}) });
    api<{ total: number; muestra: string[] }>(`/admin/mailing/destinatarios?${params}`).then(setAlcance).catch((e) => toast.error(mensajeDe(e)));
  }, [publico, cursoId, falta, def.curso]);

  // Mientras haya un envío en curso, el historial se actualiza solo.
  const enCurso = historial.datos?.mailings.some((m) => !m.terminado);
  useEffect(() => {
    if (!enCurso) return;
    const t = window.setInterval(() => historial.recargar(), 3000);
    return () => window.clearInterval(t);
  }, [enCurso]); // eslint-disable-line react-hooks/exhaustive-deps

  async function enviar(prueba: boolean) {
    setOcupado(prueba ? 'prueba' : 'envio');
    try {
      const d = await api<{ total: number }>('/admin/mailing', { body: { publico, curso_id: cursoId && def.curso !== 'no' ? cursoId : null, asunto, texto, prueba } });
      if (prueba) toast.success('Te mandamos la prueba a tu correo.');
      else {
        toast.success(`Enviando a ${d.total} ${d.total === 1 ? 'persona' : 'personas'}.`);
        setAsunto('');
        setTexto('');
        historial.recargar();
      }
    } catch (e) {
      toast.error(mensajeDe(e));
    } finally {
      setOcupado(null);
    }
  }

  function confirmar(e: FormEvent) {
    e.preventDefault();
    if (!alcance?.total) return;
    if (window.confirm(`¿Mandar «${asunto}» a ${alcance.total} ${alcance.total === 1 ? 'persona' : 'personas'}? No se puede deshacer.`)) void enviar(false);
  }

  const listo = asunto.trim().length >= 3 && texto.trim().length >= 10 && !falta;

  return (
    <div className="space-y-8">
      <form onSubmit={confirmar} className="grid gap-6 rounded-3xl border border-foreground/10 bg-card p-6 shadow-soft lg:grid-cols-[20rem_1fr]">
        <div className="space-y-3">
          <p className="rotulo">A quién</p>
          {PUBLICOS.map((p) => (
            <label key={p.id} className={cn('flex cursor-pointer gap-3 rounded-2xl border-2 px-4 py-3 text-sm transition-colors', publico === p.id ? 'border-accent/50 bg-accent/5' : 'border-foreground/10 hover:border-accent/30')}>
              <input type="radio" name="publico" className="mt-0.5" checked={publico === p.id} onChange={() => setPublico(p.id)} />
              <span><span className="block font-bold">{p.texto}</span><span className="text-xs text-muted-foreground">{p.ayuda}</span></span>
            </label>
          ))}
          {def.curso !== 'no' && (
            <Campo rotulo={def.curso === 'obligatorio' ? 'Curso' : 'Curso (opcional)'}>
              <select className="campo" value={cursoId} onChange={(e) => setCursoId(e.target.value)}>
                <option value="">{def.curso === 'obligatorio' ? 'Elegí el curso…' : 'Todos los cursos'}</option>
                {cursos.datos?.cursos.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
              </select>
            </Campo>
          )}
          {alcance && (
            <div className="rounded-2xl bg-muted/60 px-4 py-3 text-sm">
              <p className="font-black">{alcance.total} {alcance.total === 1 ? 'persona' : 'personas'}</p>
              {alcance.muestra.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground">{alcance.muestra.join(', ')}{alcance.total > alcance.muestra.length ? '…' : ''}</p>}
            </div>
          )}
          {publico !== 'curso' && <p className="text-xs text-muted-foreground">Quien pidió no recibir novedades queda afuera, y el mail lleva el enlace para darse de baja.</p>}
        </div>

        <div className="flex flex-col gap-4">
          <Campo rotulo="Asunto"><input className="campo" value={asunto} maxLength={160} onChange={(e) => setAsunto(e.target.value)} placeholder="Ej.: Mañana arrancamos: todo lo que necesitás" /></Campo>
          <Campo rotulo="Mensaje" ayuda="Arranca con «Hola, {nombre}.» solo. Si elegiste un curso, lleva un botón al aula o a la página del curso.">
            <textarea className="campo min-h-56" value={texto} maxLength={8000} onChange={(e) => setTexto(e.target.value)} />
          </Campo>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secundario" disabled={!listo || !!ocupado} onClick={() => void enviar(true)}>{ocupado === 'prueba' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} Mandarme una prueba</button>
            <button className="btn-primario" disabled={!listo || !alcance?.total || !!ocupado}>{ocupado === 'envio' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar{alcance?.total ? ` a ${alcance.total}` : ''}</button>
          </div>
        </div>
      </form>

      {historial.error && <Aviso>{historial.error}</Aviso>}
      {historial.datos && historial.datos.mailings.length > 0 && (
        <Tabla>
          <thead><tr><th>Fecha</th><th>Asunto</th><th>Público</th><th>Enviados</th></tr></thead>
          <tbody>
            {historial.datos.mailings.map((m) => (
              <tr key={m.id}>
                <td>{fechaCorta(m.created_at)}</td>
                <td className="font-semibold">{m.asunto}</td>
                <td>{PUBLICOS.find((p) => p.id === m.publico)?.texto}{m.curso ? ` · ${m.curso}` : ''}</td>
                <td>{m.enviados} de {m.total}{!m.terminado && <Loader2 className="ml-2 inline h-3.5 w-3.5 animate-spin" />}</td>
              </tr>
            ))}
          </tbody>
        </Tabla>
      )}
    </div>
  );
}

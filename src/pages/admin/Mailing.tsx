// Mailing: escribirle a un grupo o a una sola persona. Antes de enviar se ve la lista completa, se puede sacar a
// cualquiera, mandarse una prueba y ver cómo queda el correo.

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ChevronDown, Loader2, Mail, MessageCircle, Search, Send, User, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { Aviso, Campo, Pestanas, useDatos } from '@/components/ui';
import { cn, fechaCorta } from '@/lib/util';
import { Persona, Tabla } from './Admin';

const GRUPOS = [
  { id: 'curso', texto: 'Inscriptos de un curso', ayuda: 'Comunicación del curso: le llega a todos los inscriptos.', curso: 'obligatorio' },
  { id: 'sin_inscribir', texto: 'Registrados que no se inscribieron', ayuda: 'Tienen cuenta y no están inscriptos en el curso elegido.', curso: 'obligatorio' },
  { id: 'pendientes', texto: 'Empezaron a pagar y no terminaron', ayuda: 'Iniciaron el pago y no se inscribieron. Podés elegir un curso o todos.', curso: 'opcional' },
  { id: 'alumnos', texto: 'Todos los alumnos', ayuda: 'Quien tiene al menos una inscripción activa.', curso: 'no' },
  { id: 'registrados', texto: 'Todos los registrados', ayuda: 'Cualquier cuenta de la plataforma.', curso: 'no' },
] as const;
type Grupo = (typeof GRUPOS)[number]['id'];
type Publico = Grupo | 'persona';

interface Destinatario { id: string; email: string; nombre: string; apellido: string; whatsapp: string | null; sin_novedades: boolean }
interface Envio {
  id: string; publico: Publico; asunto: string; texto: string; total: number; enviados: number; excluidos: number;
  terminado: boolean; created_at: string; curso: string | null; persona: string | null;
}

const textoPublico = (m: Envio) =>
  m.publico === 'persona' ? (m.persona ?? 'Una persona') : GRUPOS.find((g) => g.id === m.publico)?.texto ?? m.publico;

/** El mismo saludo que arma el servidor, para WhatsApp y la vista previa. */
const conSaludo = (nombre: string, texto: string) => `Hola, ${nombre}.\n\n${texto}`;

/** Buscador de una persona entre las cuentas. */
function ElegirPersona({ elegida, alElegir }: { elegida: Destinatario | null; alElegir: (p: Destinatario | null) => void }) {
  const [busca, setBusca] = useState('');
  const [resultados, setResultados] = useState<Destinatario[] | null>(null);
  useEffect(() => {
    const t = busca.trim();
    if (t.length < 2) { setResultados(null); return; }
    const id = window.setTimeout(() => {
      api<{ usuarios: Destinatario[] }>(`/admin/usuarios?q=${encodeURIComponent(t)}`)
        .then((d) => setResultados(d.usuarios.slice(0, 8)))
        .catch((e) => toast.error(mensajeDe(e)));
    }, 250);
    return () => window.clearTimeout(id);
  }, [busca]);

  if (elegida) {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 rounded-2xl border-2 border-accent/50 bg-accent/5 px-4 py-3 text-sm">
          <Persona nombre={elegida.nombre} apellido={elegida.apellido} email={elegida.email} />
          <button type="button" onClick={() => alElegir(null)} className="rounded-lg p-1.5 hover:bg-foreground/5" aria-label="Elegir a otra persona"><X className="h-4 w-4" /></button>
        </div>
        {elegida.sin_novedades && <Aviso tipo="info">Pidió no recibir novedades. Mandale solo algo que le sirva o que te haya pedido.</Aviso>}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input className="campo pl-10" autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nombre o email" aria-label="Buscar a la persona" />
      </label>
      {resultados?.length === 0 && <p className="px-1 text-xs text-muted-foreground">No hay nadie con ese nombre o email.</p>}
      {resultados && resultados.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-2xl border border-foreground/10">
          {resultados.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => { alElegir(p); setBusca(''); }} className="w-full px-4 py-2.5 text-left text-sm hover:bg-accent/5">
                <Persona nombre={p.nombre} apellido={p.apellido} email={p.email} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** La lista de quienes lo reciben: se puede buscar, sacar o volver a sumar, y escribirle a cada uno por WhatsApp. */
function ListaDestinatarios({ personas, fuera, alCambiar, asunto, texto }: {
  personas: Destinatario[]; fuera: Set<string>; alCambiar: (fuera: Set<string>) => void; asunto: string; texto: string;
}) {
  const [abierta, setAbierta] = useState(personas.length <= 12);
  const [filtro, setFiltro] = useState('');
  const visibles = useMemo(() => {
    const f = filtro.trim().toLowerCase();
    return f ? personas.filter((p) => `${p.nombre} ${p.apellido} ${p.email}`.toLowerCase().includes(f)) : personas;
  }, [personas, filtro]);
  const van = personas.length - fuera.size;
  const alternar = (id: string) => {
    const n = new Set(fuera);
    if (n.has(id)) n.delete(id); else n.add(id);
    alCambiar(n);
  };

  return (
    <div className="rounded-2xl bg-muted/60 text-sm">
      <button type="button" onClick={() => setAbierta(!abierta)} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left">
        <span>
          <span className="block font-black">{van} {van === 1 ? 'persona' : 'personas'}</span>
          <span className="text-xs text-muted-foreground">{fuera.size ? `Sacaste a ${fuera.size}. ` : ''}{abierta ? 'Ocultar la lista' : 'Ver y editar la lista'}</span>
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', abierta && 'rotate-180')} />
      </button>
      {abierta && (
        <div className="space-y-2 border-t border-foreground/10 p-3">
          {personas.length > 8 && <input className="campo !py-2 text-sm" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar en la lista" />}
          <ul className="max-h-80 space-y-1 overflow-y-auto pr-1">
            {visibles.map((p) => {
              const sale = !fuera.has(p.id);
              const wa = p.whatsapp && texto.trim()
                ? `https://wa.me/${p.whatsapp}?text=${encodeURIComponent(`${asunto.trim() ? `*${asunto.trim()}*\n\n` : ''}${conSaludo(p.nombre, texto.trim())}`)}`
                : p.whatsapp ? `https://wa.me/${p.whatsapp}` : null;
              return (
                <li key={p.id} className={cn('flex items-center gap-2 rounded-xl bg-card px-2.5 py-2', !sale && 'opacity-45')}>
                  <input type="checkbox" checked={sale} onChange={() => alternar(p.id)} className="h-4 w-4 shrink-0" aria-label={sale ? `Sacar a ${p.nombre}` : `Volver a sumar a ${p.nombre}`} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className={cn('block truncate font-bold', !sale && 'line-through')}>{p.nombre} {p.apellido}</span>
                    <span className="block truncate text-xs text-muted-foreground">{p.email}</span>
                  </span>
                  {wa && (
                    <a href={wa} target="_blank" rel="noopener noreferrer" title="Escribirle por WhatsApp con este mensaje" className="shrink-0 rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-50">
                      <MessageCircle className="h-4 w-4" />
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
          {personas.length > 1 && (
            <div className="flex gap-3 px-1 text-xs font-bold">
              {fuera.size > 0 && <button type="button" className="enlace" onClick={() => alCambiar(new Set())}>Sumar a todos</button>}
              {fuera.size < personas.length && <button type="button" className="enlace" onClick={() => alCambiar(new Set(personas.map((p) => p.id)))}>Sacar a todos</button>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function Mailing() {
  const cursos = useDatos(() => api<{ cursos: { id: string; titulo: string }[] }>('/admin/cursos'));
  const historial = useDatos(() => api<{ mailings: Envio[] }>('/admin/mailing'));
  const [modo, setModo] = useState<'grupo' | 'persona'>('grupo');
  const [grupo, setGrupo] = useState<Grupo>('curso');
  const [persona, setPersona] = useState<Destinatario | null>(null);
  const [cursoId, setCursoId] = useState('');
  const [asunto, setAsunto] = useState('');
  const [texto, setTexto] = useState('');
  const [personas, setPersonas] = useState<Destinatario[] | null>(null);
  const [fuera, setFuera] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState<'prueba' | 'envio' | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);

  const publico: Publico = modo === 'persona' ? 'persona' : grupo;
  const def = GRUPOS.find((g) => g.id === grupo)!;
  const usaCurso = modo === 'persona' ? 'opcional' : def.curso;
  const falta = modo === 'persona' ? !persona : def.curso === 'obligatorio' && !cursoId;
  const cursoElegido = usaCurso !== 'no' && cursoId ? cursoId : null;

  useEffect(() => {
    setPersonas(null);
    setFuera(new Set());
    if (falta) return;
    if (modo === 'persona' && persona) { setPersonas([persona]); return; }
    const params = new URLSearchParams({ publico, ...(cursoElegido ? { curso_id: cursoElegido } : {}) });
    api<{ personas: Destinatario[] }>(`/admin/mailing/destinatarios?${params}`).then((d) => setPersonas(d.personas)).catch((e) => toast.error(mensajeDe(e)));
  }, [publico, cursoElegido, falta, modo, persona]);

  // Mientras haya un envío en curso, el historial se actualiza solo.
  const enCurso = historial.datos?.mailings.some((m) => !m.terminado);
  useEffect(() => {
    if (!enCurso) return;
    const t = window.setInterval(() => historial.recargar(), 3000);
    return () => window.clearInterval(t);
  }, [enCurso]); // eslint-disable-line react-hooks/exhaustive-deps

  const van = personas ? personas.length - fuera.size : 0;
  const nombreCurso = cursos.datos?.cursos.find((c) => c.id === cursoElegido)?.titulo;
  const boton = !cursoElegido ? null : publico === 'curso' ? 'Ir al aula' : publico === 'pendientes' ? 'Completar mi inscripción' : 'Ver el curso';
  const conBaja = publico !== 'curso' && publico !== 'persona';

  async function enviar(prueba: boolean) {
    setOcupado(prueba ? 'prueba' : 'envio');
    try {
      const d = await api<{ total: number }>('/admin/mailing', {
        body: { publico, curso_id: cursoElegido, usuario_id: persona && modo === 'persona' ? persona.id : null, asunto, texto, prueba, excluir: [...fuera] },
      });
      if (prueba) toast.success('Te mandamos la prueba a tu correo.');
      else {
        toast.success(modo === 'persona' && persona ? `Enviado a ${persona.nombre}.` : `Enviando a ${d.total} ${d.total === 1 ? 'persona' : 'personas'}.`);
        setAsunto('');
        setTexto('');
        setFuera(new Set());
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
    if (!van) return;
    const quien = modo === 'persona' && persona ? `${persona.nombre} ${persona.apellido} (${persona.email})` : `${van} ${van === 1 ? 'persona' : 'personas'}`;
    if (window.confirm(`¿Mandar «${asunto}» a ${quien}? No se puede deshacer.`)) void enviar(false);
  }

  const listo = asunto.trim().length >= 3 && texto.trim().length >= 10 && !falta;
  const ejemplo = modo === 'persona' && persona ? persona.nombre : personas?.find((p) => !fuera.has(p.id))?.nombre ?? 'Laura';

  return (
    <div className="space-y-8">
      <form onSubmit={confirmar} className="grid gap-6 rounded-3xl border border-foreground/10 bg-card p-6 shadow-soft lg:grid-cols-[22rem_1fr]">
        <div className="space-y-3">
          <p className="rotulo">A quién</p>
          <Pestanas
            opciones={[{ id: 'grupo', texto: 'Un grupo', icono: Users }, { id: 'persona', texto: 'Una persona', icono: User }] as const}
            activa={modo}
            alCambiar={setModo}
          />
          {modo === 'grupo'
            ? GRUPOS.map((g) => (
                <label key={g.id} className={cn('flex cursor-pointer gap-3 rounded-2xl border-2 px-4 py-3 text-sm transition-colors', grupo === g.id ? 'border-accent/50 bg-accent/5' : 'border-foreground/10 hover:border-accent/30')}>
                  <input type="radio" name="grupo" className="mt-0.5" checked={grupo === g.id} onChange={() => setGrupo(g.id)} />
                  <span><span className="block font-bold">{g.texto}</span><span className="text-xs text-muted-foreground">{g.ayuda}</span></span>
                </label>
              ))
            : <ElegirPersona elegida={persona} alElegir={setPersona} />}
          {usaCurso !== 'no' && (
            <Campo rotulo={usaCurso === 'obligatorio' ? 'Curso' : modo === 'persona' ? 'Botón a un curso (opcional)' : 'Curso (opcional)'}>
              <select className="campo" value={cursoId} onChange={(e) => setCursoId(e.target.value)}>
                <option value="">{usaCurso === 'obligatorio' ? 'Elegí el curso…' : modo === 'persona' ? 'Sin botón' : 'Todos los cursos'}</option>
                {cursos.datos?.cursos.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
              </select>
            </Campo>
          )}
          {personas && modo === 'grupo' && (
            personas.length
              ? <ListaDestinatarios personas={personas} fuera={fuera} alCambiar={setFuera} asunto={asunto} texto={texto} />
              : <p className="rounded-2xl bg-muted/60 px-4 py-3 text-sm font-bold">Este grupo no tiene a nadie todavía.</p>
          )}
          {modo === 'persona' && persona?.whatsapp && (
            <a href={`https://wa.me/${persona.whatsapp}${texto.trim() ? `?text=${encodeURIComponent(conSaludo(persona.nombre, texto.trim()))}` : ''}`} target="_blank" rel="noopener noreferrer" className="btn-secundario w-full">
              <MessageCircle className="h-4 w-4" /> Mandárselo por WhatsApp
            </a>
          )}
          {conBaja && <p className="text-xs text-muted-foreground">Quien pidió no recibir novedades queda afuera, y el mail lleva el enlace para darse de baja.</p>}
        </div>

        <div className="flex flex-col gap-4">
          <Campo rotulo="Asunto"><input className="campo" value={asunto} maxLength={160} onChange={(e) => setAsunto(e.target.value)} placeholder="Ej.: Mañana arrancamos: todo lo que necesitás" /></Campo>
          <Campo rotulo="Mensaje" ayuda="El saludo «Hola, {nombre}.» se pone solo, con el nombre de cada persona.">
            <textarea className="campo min-h-56" value={texto} maxLength={8000} onChange={(e) => setTexto(e.target.value)} />
          </Campo>

          {(asunto.trim() || texto.trim()) && (
            <div className="rounded-2xl border border-dashed border-foreground/15 p-4 text-sm">
              <p className="rotulo mb-2">Así le llega a {ejemplo}</p>
              <p className="font-black">{asunto || 'Sin asunto'}</p>
              <p className="mt-2 whitespace-pre-line text-foreground/80">{conSaludo(ejemplo, texto)}</p>
              {boton && <span className="mt-3 inline-flex rounded-xl bg-navy-deep px-4 py-2 text-xs font-bold text-white">{boton}{nombreCurso ? ` · ${nombreCurso}` : ''}</span>}
              {conBaja && <p className="mt-3 text-xs text-muted-foreground">¿No querés recibir más novedades? Darte de baja.</p>}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secundario" disabled={!listo || !!ocupado} onClick={() => void enviar(true)}>{ocupado === 'prueba' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} Mandarme una prueba</button>
            <button className="btn-primario" disabled={!listo || !van || !!ocupado}>
              {ocupado === 'envio' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {modo === 'persona' && persona ? ` Enviar a ${persona.nombre}` : ` Enviar${van ? ` a ${van}` : ''}`}
            </button>
          </div>
        </div>
      </form>

      {historial.error && <Aviso>{historial.error}</Aviso>}
      {historial.datos && historial.datos.mailings.length > 0 && (
        <Tabla>
          <thead><tr><th>Fecha</th><th>Asunto</th><th>A quién</th><th>Enviados</th></tr></thead>
          <tbody>
            {historial.datos.mailings.map((m) => (
              <tr key={m.id} className="cursor-pointer align-top" onClick={() => setAbierto(abierto === m.id ? null : m.id)}>
                <td className="whitespace-nowrap">{fechaCorta(m.created_at)}</td>
                <td>
                  <span className="font-semibold">{m.asunto}</span>
                  {abierto === m.id
                    ? <span className="mt-2 block max-w-xl whitespace-pre-line text-xs text-muted-foreground">{m.texto}</span>
                    : <span className="block text-xs text-muted-foreground">Ver el mensaje</span>}
                </td>
                <td>{textoPublico(m)}{m.curso ? ` · ${m.curso}` : ''}{m.excluidos > 0 && <span className="block text-xs text-muted-foreground">Sacaste a {m.excluidos}</span>}</td>
                <td className="whitespace-nowrap">{m.enviados} de {m.total}{!m.terminado && <Loader2 className="ml-2 inline h-3.5 w-3.5 animate-spin" />}</td>
              </tr>
            ))}
          </tbody>
        </Tabla>
      )}
    </div>
  );
}

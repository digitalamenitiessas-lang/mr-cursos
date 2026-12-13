// Panel de administración: tablero, cursos, alumnos, pagos y certificados.

import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Award, BookOpen, Gauge, Mail, Star, Download, GraduationCap, Loader2, MessageCircleQuestion, Plus, Search, Sparkles, Users, Wallet } from 'lucide-react';
import { OpinionesAdmin, PreguntasAdmin } from './Campus';
import { CostosAdmin } from './Costos';
import Mailing from './Mailing';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { Aviso, Cargando, Pestanas, Vacio, useDatos } from '@/components/ui';
import { Aparecer, Contador, seguirMouse } from '@/components/efectos';
import { ars, cn, dinero, fechaCorta, precioTexto, usd } from '@/lib/util';
import { Portada } from '../Inicio';

/** Cuadrado con las iniciales, como el del menú. */
export function Iniciales({ nombre, apellido }: { nombre: string; apellido?: string }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#4c93b5] to-[#66accc] text-xs font-black text-navy-deep">
      {/* Si viene el nombre completo en un solo dato, la segunda inicial sale de la segunda palabra. */}
      {((nombre?.[0] ?? '') + ((apellido ?? nombre?.trim().split(/\s+/)[1])?.[0] ?? '')).toUpperCase()}
    </span>
  );
}

/** Persona en una tabla: iniciales, nombre y email debajo. */
export function Persona({ nombre, apellido, email }: { nombre: string; apellido?: string; email?: string }) {
  return (
    <span className="flex items-center gap-3">
      <Iniciales nombre={nombre} apellido={apellido} />
      <span className="min-w-0">
        <span className="block font-bold leading-tight">{nombre} {apellido}</span>
        {email && <span className="block text-xs font-medium text-muted-foreground">{email}</span>}
      </span>
    </span>
  );
}

export const Tabla = ({ children }: { children: ReactNode }) => (
  <div className="overflow-x-auto rounded-3xl border border-foreground/10 bg-card shadow-soft"><table className="tabla">{children}</table></div>
);

function Tablero() {
  const { datos } = useDatos(() => api('/admin/resumen'));
  const t = datos?.totales;
  const cobrado = t ? [t.cobrado_ars ? ars(t.cobrado_ars) : null, t.cobrado_usd ? usd(t.cobrado_usd) : null].filter(Boolean).join(' + ') || '$ 0' : null;
  const cifras: Array<{ rotulo: string; icono: typeof Users; numero?: number; texto?: string | null; tono: string }> = [
    { rotulo: 'Alumnos registrados', icono: Users, numero: t?.alumnos ?? 0, tono: 'from-[#4c93b5] to-[#66accc]' },
    { rotulo: 'Inscripciones activas', icono: GraduationCap, numero: t?.inscripciones ?? 0, tono: 'from-indigo-500 to-indigo-400' },
    { rotulo: 'Certificados emitidos', icono: Award, numero: t?.certificados ?? 0, tono: 'from-emerald-600 to-emerald-400' },
    { rotulo: 'Cobrado', icono: Wallet, texto: cobrado, tono: 'from-[#01101e] to-[#313852]' },
    { rotulo: 'IA, últimos 30 días', icono: Sparkles, texto: t ? `US$ ${t.ia_costo_30d.toFixed(2)}` : null, tono: 'from-sky-600 to-sky-400' },
  ];
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
      {cifras.map(({ rotulo, icono: Icono, numero, texto, tono }, i) => (
        <Aparecer key={rotulo} retardo={i * 70} className={i === 4 ? 'col-span-2 lg:col-span-1' : undefined}>
          <div onMouseMove={seguirMouse} className="tarjeta-tec group h-full !rounded-3xl p-5">
            <span className={cn('flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg transition-transform duration-500 group-hover:rotate-3 group-hover:scale-110', tono)}>
              <Icono className="h-5 w-5" />
            </span>
            <p className="mt-4 text-3xl font-black leading-none tracking-tight">
              {numero !== undefined ? <Contador valor={numero} /> : <span className="text-2xl">{texto ?? '—'}</span>}
            </p>
            <p className="mt-2 text-[11px] font-black uppercase tracking-widest text-muted-foreground">{rotulo}</p>
          </div>
        </Aparecer>
      ))}
    </div>
  );
}

function Cursos() {
  const navegar = useNavigate();
  const { datos, error, cargando } = useDatos(() => api('/admin/cursos'));
  const [titulo, setTitulo] = useState('');
  const [creando, setCreando] = useState(false);

  async function crear(e: FormEvent) {
    e.preventDefault();
    setCreando(true);
    try {
      const { id } = await api('/admin/cursos', { body: { titulo } });
      navegar(`/admin/cursos/${id}`);
    } catch (err) {
      toast.error(mensajeDe(err));
      setCreando(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={crear} className="flex flex-col gap-2 rounded-3xl border border-foreground/10 bg-card p-2.5 shadow-soft transition-shadow duration-300 focus-within:shadow-medium sm:flex-row">
        <input className="campo border-transparent text-base focus:border-transparent focus:ring-0" placeholder="Título del curso nuevo…" value={titulo} onChange={(e) => setTitulo(e.target.value)} required minLength={3} aria-label="Título del curso nuevo" />
        <button className="btn-primario group shrink-0" disabled={creando}>
          <span className="con-brillo absolute inset-0" />{creando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Crear curso
        </button>
      </form>
      {cargando && !datos && <Cargando />}
      {error && <Aviso>{error}</Aviso>}
      {datos?.cursos.length === 0 && <Vacio titulo="Todavía no hay cursos">Creá el primero con el formulario de arriba.</Vacio>}
      {datos?.cursos.length > 0 && (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {datos.cursos.map((c: any, i: number) => (
            <Aparecer key={c.id} retardo={i * 80}>
              <Link to={`/admin/cursos/${c.id}`} onMouseMove={seguirMouse} className="tarjeta-tec group flex h-full flex-col">
                <div className="relative">
                  <Portada curso={c} />
                  <span className={cn('absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-widest shadow-lg',
                    c.estado === 'publicado' ? 'bg-emerald-400 text-emerald-950' : c.estado === 'proximamente' ? 'bg-sky-200 text-sky-950' : 'bg-white/90 text-navy-deep')}>
                    <span className={cn('h-1.5 w-1.5 rounded-full', c.estado === 'publicado' ? 'animate-pulse bg-emerald-900' : 'bg-navy-deep/40')} />
                    {c.estado === 'publicado' ? 'Publicado' : c.estado === 'proximamente' ? 'Próximamente' : 'Borrador'}
                  </span>
                  <span className="absolute bottom-4 right-4 rounded-full bg-white px-3.5 py-1.5 text-sm font-black text-navy-deep shadow-lg">{precioTexto(c).split(' · ')[0] || 'Sin precio'}</span>
                </div>
                <div className="flex flex-1 flex-col p-6">
                  <h3 className="flex-1 text-lg font-black leading-tight transition-colors duration-300 group-hover:text-accent">{c.titulo}</h3>
                  <dl className="mt-5 grid grid-cols-3 gap-2 border-t border-foreground/10 pt-4 text-center">
                    {([['Clases', c.total_clases], ['Preguntas', c.requiere_examen ? c.total_preguntas : '—'], ['Inscriptos', c.inscriptos]] as const).map(([rotulo, valor]) => (
                      <div key={rotulo}>
                        <dd className="text-xl font-black leading-none">{valor}</dd>
                        <dt className="mt-1.5 text-[10px] font-black uppercase tracking-widest text-muted-foreground">{rotulo}</dt>
                      </div>
                    ))}
                  </dl>
                  {c.modalidad === 'en_vivo' && c.total_materiales > 0 && (
                    <p className="mt-3 text-center text-xs font-semibold text-muted-foreground">
                      En vivo · {c.total_materiales} {c.total_materiales === 1 ? 'material complementario' : 'materiales complementarios'}
                    </p>
                  )}
                </div>
              </Link>
            </Aparecer>
          ))}
        </div>
      )}
    </div>
  );
}

function Alumnos() {
  const { usuario: yo } = useSesion();
  const [busqueda, setBusqueda] = useState('');
  const [q, setQ] = useState('');
  const { datos, error, cargando, recargar } = useDatos(() => api(`/admin/usuarios?q=${encodeURIComponent(q)}`), [q]);

  async function cambiar(id: string, body: object, confirmacion: string) {
    if (!window.confirm(confirmacion)) return;
    try {
      await api(`/admin/usuarios/${id}`, { metodo: 'PATCH', body });
      recargar();
    } catch (e) {
      toast.error(mensajeDe(e));
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={(e) => { e.preventDefault(); setQ(busqueda.trim()); }} className="flex max-w-lg gap-2 rounded-3xl border border-foreground/10 bg-card p-2 shadow-soft transition-shadow duration-300 focus-within:shadow-medium">
        <input className="campo border-transparent focus:border-transparent focus:ring-0" placeholder="Buscar por nombre o email…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} aria-label="Buscar alumnos" />
        <button className="btn-primario shrink-0"><Search className="h-4 w-4" /> Buscar</button>
      </form>
      {cargando && !datos && <Cargando />}
      {error && <Aviso>{error}</Aviso>}
      {datos?.usuarios.length === 0 && <Vacio titulo="Sin resultados" />}
      {datos?.usuarios.length > 0 && (
        <Tabla>
          <thead><tr><th>Persona</th><th>País</th><th>Cursos</th><th>Alta</th><th>Rol</th><th></th></tr></thead>
          <tbody>
            {datos.usuarios.map((u: any) => (
              <tr key={u.id} className={u.activo ? '' : 'opacity-50'}>
                <td>
                  <span className="flex items-center gap-2">
                    <Persona nombre={u.nombre} apellido={u.apellido} email={u.email} />
                    {!u.email_verificado && <span className="insignia bg-amber-100 text-amber-900">sin verificar</span>}
                  </span>
                </td>
                <td>{u.pais || '—'}</td>
                <td className="font-bold">{u.cursos}</td>
                <td className="whitespace-nowrap">{fechaCorta(u.created_at)}</td>
                <td>{u.rol === 'admin' ? <span className="insignia bg-navy-deep text-white">Admin</span> : <span className="insignia bg-foreground/5">Alumno</span>}</td>
                <td className="whitespace-nowrap text-right">
                  {u.id !== yo?.id && (
                    <>
                      <button className="btn-fantasma btn-chico" onClick={() => cambiar(u.id, { rol: u.rol === 'admin' ? 'alumno' : 'admin' }, u.rol === 'admin' ? `¿Quitarle el rol de administrador a ${u.email}?` : `¿Darle acceso de administrador a ${u.email}? Va a poder editar cursos y ver pagos.`)}>
                        {u.rol === 'admin' ? 'Quitar admin' : 'Hacer admin'}
                      </button>
                      <button className="btn-fantasma btn-chico" onClick={() => cambiar(u.id, { activo: !u.activo }, u.activo ? `¿Deshabilitar la cuenta de ${u.email}? No va a poder ingresar.` : `¿Volver a habilitar la cuenta de ${u.email}?`)}>
                        {u.activo ? 'Deshabilitar' : 'Habilitar'}
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Tabla>
      )}
    </div>
  );
}

const ESTADO_PAGO: Record<string, string> = {
  aprobado: 'bg-exito/10 text-exito',
  pendiente: 'bg-amber-100 text-amber-900',
  rechazado: 'bg-destructive/10 text-destructive',
  reembolsado: 'bg-foreground/5 text-muted-foreground',
};
const PROVEEDOR: Record<string, string> = { stripe: 'Stripe', mercadopago: 'Mercado Pago', simulado: 'Prueba', transferencia: 'Transferencia' };

const ORIGEN_INSCRIPCION: Record<string, string> = { gratis: 'Gratis', stripe: 'Stripe', mercadopago: 'Mercado Pago', simulado: 'Prueba', admin: 'Alta manual', transferencia: 'Transferencia' };

function Inscriptos() {
  const [curso, setCurso] = useState('');
  const [busca, setBusca] = useState('');
  const cursos = useDatos(() => api('/admin/cursos'));
  const { datos, error, cargando } = useDatos(() => api(`/admin/inscripciones${curso ? `?curso=${curso}` : ''}`), [curso]);
  const t = busca.trim().toLowerCase();
  const filas = (datos?.inscripciones ?? []).filter((i: any) => !t || `${i.nombre} ${i.apellido} ${i.email}`.toLowerCase().includes(t));
  const activas = filas.filter((i: any) => i.estado === 'activa').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <select className="campo sm:max-w-xs" value={curso} onChange={(e) => setCurso(e.target.value)}>
          <option value="">Todos los cursos</option>
          {cursos.datos?.cursos.map((c: any) => <option key={c.id} value={c.id}>{c.titulo} ({c.inscriptos})</option>)}
        </select>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input className="campo pl-10" placeholder="Buscar por nombre o email" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <a href={`/api/admin/inscripciones/planilla${curso ? `?curso=${curso}` : ''}`} className="btn-secundario shrink-0"><Download className="h-4 w-4" /> Descargar planilla</a>
      </div>
      {cargando && <Cargando />}
      {error && <Aviso>{error}</Aviso>}
      {datos && !filas.length && <Vacio titulo={busca ? 'Nadie coincide con la búsqueda' : 'Todavía no hay inscriptos'} />}
      {datos && filas.length > 0 && (
        <>
          <p className="text-sm font-semibold text-muted-foreground">{filas.length} inscripciones · {activas} con acceso</p>
          <Tabla>
            <thead><tr><th>Alumno</th><th>WhatsApp</th><th>Curso</th><th>Ingresó por</th><th>Pagó</th><th>Desde</th><th>Avance</th><th>Nota</th><th>Certificado</th></tr></thead>
            <tbody>
              {filas.map((i: any) => (
                <tr key={i.inscripcion_id} className={i.estado === 'activa' ? '' : 'opacity-50'}>
                  <td><Persona nombre={i.nombre} apellido={i.apellido} email={i.email} /></td>
                  <td className="whitespace-nowrap">{i.whatsapp ? <a href={`https://wa.me/${i.whatsapp}`} target="_blank" rel="noopener noreferrer" className="font-bold text-emerald-700 hover:underline">+{i.whatsapp}</a> : <span className="text-muted-foreground">—</span>}</td>
                  <td className="font-medium"><Link to={`/admin/cursos/${i.curso_id}`} className="hover:text-accent">{i.curso}</Link></td>
                  <td><span className="insignia bg-foreground/5">{ORIGEN_INSCRIPCION[i.origen] ?? i.origen}</span></td>
                  <td className="whitespace-nowrap font-bold">{i.pago_centavos != null ? dinero(i.pago_centavos, i.pago_moneda) : '—'}</td>
                  <td className="whitespace-nowrap">{fechaCorta(i.created_at)}</td>
                  <td className="whitespace-nowrap">{i.clases_vistas}/{i.total_clases}</td>
                  <td className="font-bold">{i.mejor_nota ?? '—'}</td>
                  <td className="font-mono text-xs">{i.certificado ? <Link to={`/verificar/${i.certificado}`} className="hover:text-accent">{i.certificado}</Link> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        </>
      )}
    </div>
  );
}

function Pagos() {
  const { datos, error, cargando } = useDatos(() => api('/admin/pagos'));
  if (cargando) return <Cargando />;
  if (error) return <Aviso>{error}</Aviso>;
  if (!datos.pagos.length) return <Vacio titulo="Todavía no hay pagos" />;
  return (
    <Tabla>
      <thead><tr><th>Fecha</th><th>Alumno</th><th>Curso</th><th>Medio</th><th>Monto</th><th>Estado</th><th>Referencia</th></tr></thead>
      <tbody>
        {datos.pagos.map((p: any) => (
          <tr key={p.id}>
            <td className="whitespace-nowrap">{fechaCorta(p.created_at)}</td>
            <td><Persona nombre={p.nombre} apellido={p.apellido} email={p.email} /></td>
            <td className="font-medium">{p.curso}</td>
            <td><span className="insignia bg-foreground/5">{PROVEEDOR[p.proveedor]}</span></td>
            <td className="whitespace-nowrap text-base font-black">{dinero(p.monto_centavos, p.moneda)}</td>
            <td><span className={cn('insignia capitalize', ESTADO_PAGO[p.estado])}><span className="h-1.5 w-1.5 rounded-full bg-current" />{p.estado}</span></td>
            <td className="font-mono text-xs text-muted-foreground">{p.pago_externo_id || '—'}</td>
          </tr>
        ))}
      </tbody>
    </Tabla>
  );
}

function CertificadosAdmin() {
  const { datos, error, cargando, recargar } = useDatos(() => api('/admin/certificados'));

  async function revocar(c: any) {
    const motivo = window.prompt(`Vas a revocar el certificado ${c.codigo} de ${c.nombre_alumno}.\nQuien escanee el QR lo va a ver como no válido.\n\nMotivo:`);
    if (!motivo?.trim()) return;
    try {
      await api(`/admin/certificados/${c.id}`, { metodo: 'PATCH', body: { revocado: true, motivo: motivo.trim() } });
      recargar();
    } catch (e) {
      toast.error(mensajeDe(e));
    }
  }
  async function restaurar(c: any) {
    if (!window.confirm(`¿Volver a dar por válido el certificado ${c.codigo}?`)) return;
    try {
      await api(`/admin/certificados/${c.id}`, { metodo: 'PATCH', body: { revocado: false } });
      recargar();
    } catch (e) {
      toast.error(mensajeDe(e));
    }
  }

  if (cargando && !datos) return <Cargando />;
  if (error) return <Aviso>{error}</Aviso>;
  if (!datos.certificados.length) return <Vacio titulo="Todavía no se emitieron certificados" />;
  return (
    <Tabla>
      <thead><tr><th>Código</th><th>Alumno</th><th>Curso</th><th>Nota</th><th>Emitido</th><th>Estado</th><th></th></tr></thead>
      <tbody>
        {datos.certificados.map((c: any) => (
          <tr key={c.id}>
            <td className="whitespace-nowrap"><Link to={`/verificar/${c.codigo}`} className="rounded-lg bg-foreground/5 px-2.5 py-1 font-mono text-xs font-bold tracking-wide transition-colors hover:bg-accent/15 hover:text-accent">{c.codigo}</Link></td>
            <td><Persona nombre={c.nombre_alumno} email={c.email} /></td>
            <td className="font-medium">{c.titulo_curso}</td>
            <td className="font-bold">{c.nota ?? '—'}</td>
            <td className="whitespace-nowrap">{fechaCorta(c.emitido_at)}</td>
            <td>
              {c.revocado_at
                ? <span className="insignia bg-destructive/10 text-destructive" title={c.motivo_revocacion}><span className="h-1.5 w-1.5 rounded-full bg-current" />Revocado</span>
                : <span className="insignia bg-exito/10 text-exito"><span className="h-1.5 w-1.5 rounded-full bg-current" />Válido</span>}
            </td>
            <td className="whitespace-nowrap text-right">
              {!c.revocado_at && <a href={`/api/certificados/${c.codigo}/pdf`} target="_blank" rel="noopener noreferrer" className="btn-fantasma btn-chico"><Download className="h-3.5 w-3.5" /> PDF</a>}
              {c.revocado_at ? <button className="btn-fantasma btn-chico" onClick={() => restaurar(c)}>Restaurar</button> : <button className="btn-fantasma btn-chico" onClick={() => revocar(c)}>Revocar</button>}
            </td>
          </tr>
        ))}
      </tbody>
    </Tabla>
  );
}

const PESTANAS = [
  { id: 'cursos', texto: 'Cursos', icono: BookOpen, componente: Cursos },
  { id: 'inscriptos', texto: 'Inscriptos', icono: GraduationCap, componente: Inscriptos },
  { id: 'preguntas', texto: 'Preguntas', icono: MessageCircleQuestion, componente: PreguntasAdmin },
  { id: 'opiniones', texto: 'Opiniones', icono: Star, componente: OpinionesAdmin },
  { id: 'mailing', texto: 'Mailing', icono: Mail, componente: Mailing },
  { id: 'alumnos', texto: 'Personas', icono: Users, componente: Alumnos },
  { id: 'pagos', texto: 'Pagos', icono: Wallet, componente: Pagos },
  { id: 'certificados', texto: 'Certificados', icono: Award, componente: CertificadosAdmin },
  { id: 'costos', texto: 'Costos', icono: Gauge, componente: CostosAdmin },
] as const;

export default function Admin() {
  const { usuario } = useSesion();
  const [params, setParams] = useSearchParams();
  const activa = PESTANAS.find((p) => p.id === params.get('tab')) ?? PESTANAS[0];
  const Componente = activa.componente;

  return (
    <div className="relative">
      <div className="grilla-tec mascara-abajo pointer-events-none absolute inset-x-0 top-0 h-96" aria-hidden />
      <div className="container relative space-y-8 py-10 md:py-12">
        <header className="animate-fade-in-up">
          <span className="pildora">Panel del estudio</span>
          <h1 className="mt-4 text-4xl font-black leading-tight md:text-5xl">Hola, {usuario?.nombre}. <span className="texto-degrade-claro">Así viene la plataforma.</span></h1>
        </header>
        <Tablero />
        <Pestanas opciones={PESTANAS} activa={activa.id} alCambiar={(id) => setParams({ tab: id })} />
        <div key={activa.id} className="animate-fade-in-up"><Componente /></div>
      </div>
    </div>
  );
}

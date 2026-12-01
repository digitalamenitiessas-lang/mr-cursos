// Panel de administración: tablero, cursos, alumnos, pagos y certificados.

import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { Aviso, Cargando, Vacio, useDatos } from '@/components/ui';
import { ars, cn, dinero, fechaCorta, precioTexto, usd } from '@/lib/util';

function Tablero() {
  const { datos } = useDatos(() => api('/admin/resumen'));
  const t = datos?.totales;
  const cifras = [
    { rotulo: 'Alumnos registrados', valor: t?.alumnos },
    { rotulo: 'Inscripciones activas', valor: t?.inscripciones },
    { rotulo: 'Certificados emitidos', valor: t?.certificados },
    { rotulo: 'Cobrado', valor: t ? [t.cobrado_ars ? ars(t.cobrado_ars) : null, t.cobrado_usd ? usd(t.cobrado_usd) : null].filter(Boolean).join(' + ') || '$ 0' : undefined },
    { rotulo: 'IA, últimos 30 días', valor: t ? `US$ ${t.ia_costo_30d.toFixed(2)}` : undefined },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      {cifras.map((c) => (
        <div key={c.rotulo} className="tarjeta p-4">
          <p className="text-xs text-muted-foreground">{c.rotulo}</p>
          <p className="mt-1 text-xl font-bold">{c.valor ?? '—'}</p>
        </div>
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
    <div className="space-y-4">
      <form onSubmit={crear} className="tarjeta flex flex-col gap-2 p-4 sm:flex-row">
        <input className="campo" placeholder="Título del curso nuevo" value={titulo} onChange={(e) => setTitulo(e.target.value)} required minLength={3} aria-label="Título del curso nuevo" />
        <button className="btn-primario shrink-0" disabled={creando}>{creando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Crear curso</button>
      </form>
      {cargando && <Cargando />}
      {error && <Aviso>{error}</Aviso>}
      {datos?.cursos.length === 0 && <Vacio titulo="Todavía no hay cursos">Creá el primero con el formulario de arriba.</Vacio>}
      {datos?.cursos.length > 0 && (
        <div className="tarjeta overflow-x-auto">
          <table className="tabla">
            <thead><tr><th>Curso</th><th>Estado</th><th>Precio</th><th>Clases</th><th>Examen</th><th>Inscriptos</th></tr></thead>
            <tbody>
              {datos.cursos.map((c: any) => (
                <tr key={c.id} className="hover:bg-muted/40">
                  <td><Link to={`/admin/cursos/${c.id}`} className="font-semibold hover:text-accent">{c.titulo}</Link></td>
                  <td><span className={cn('insignia', c.estado === 'publicado' ? 'bg-exito/10 text-exito' : 'bg-muted text-muted-foreground')}>{c.estado === 'publicado' ? 'Publicado' : 'Borrador'}</span></td>
                  <td className="whitespace-nowrap">{precioTexto(c) || '—'}</td>
                  <td>{c.total_clases}</td>
                  <td>{c.requiere_examen ? `${c.total_preguntas} preguntas` : 'No'}</td>
                  <td>{c.inscriptos}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
    <div className="space-y-4">
      <form onSubmit={(e) => { e.preventDefault(); setQ(busqueda.trim()); }} className="flex gap-2">
        <input className="campo max-w-sm" placeholder="Buscar por nombre o email" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} aria-label="Buscar alumnos" />
        <button className="btn-secundario"><Search className="h-4 w-4" /> Buscar</button>
      </form>
      {cargando && <Cargando />}
      {error && <Aviso>{error}</Aviso>}
      {datos?.usuarios.length === 0 && <Vacio titulo="Sin resultados" />}
      {datos?.usuarios.length > 0 && (
        <div className="tarjeta overflow-x-auto">
          <table className="tabla">
            <thead><tr><th>Nombre</th><th>Email</th><th>País</th><th>Cursos</th><th>Alta</th><th>Rol</th><th></th></tr></thead>
            <tbody>
              {datos.usuarios.map((u: any) => (
                <tr key={u.id} className={u.activo ? '' : 'opacity-50'}>
                  <td className="font-semibold">{u.nombre} {u.apellido}</td>
                  <td>{u.email} {!u.email_verificado && <span className="insignia bg-amber-100 text-amber-900">sin verificar</span>}</td>
                  <td>{u.pais || '—'}</td>
                  <td>{u.cursos}</td>
                  <td className="whitespace-nowrap">{fechaCorta(u.created_at)}</td>
                  <td>{u.rol === 'admin' ? <span className="insignia bg-navy-deep text-white">Admin</span> : 'Alumno'}</td>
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
          </table>
        </div>
      )}
    </div>
  );
}

const ESTADO_PAGO: Record<string, string> = {
  aprobado: 'bg-exito/10 text-exito',
  pendiente: 'bg-amber-100 text-amber-900',
  rechazado: 'bg-destructive/10 text-destructive',
  reembolsado: 'bg-muted text-muted-foreground',
};
const PROVEEDOR: Record<string, string> = { stripe: 'Stripe', mercadopago: 'Mercado Pago', simulado: 'Prueba' };

function Pagos() {
  const { datos, error, cargando } = useDatos(() => api('/admin/pagos'));
  if (cargando) return <Cargando />;
  if (error) return <Aviso>{error}</Aviso>;
  if (!datos.pagos.length) return <Vacio titulo="Todavía no hay pagos" />;
  return (
    <div className="tarjeta overflow-x-auto">
      <table className="tabla">
        <thead><tr><th>Fecha</th><th>Alumno</th><th>Curso</th><th>Medio</th><th>Monto</th><th>Estado</th><th>Referencia</th></tr></thead>
        <tbody>
          {datos.pagos.map((p: any) => (
            <tr key={p.id}>
              <td className="whitespace-nowrap">{fechaCorta(p.created_at)}</td>
              <td>{p.nombre} {p.apellido}<br /><span className="text-xs text-muted-foreground">{p.email}</span></td>
              <td>{p.curso}</td>
              <td>{PROVEEDOR[p.proveedor]}</td>
              <td className="whitespace-nowrap font-semibold">{dinero(p.monto_centavos, p.moneda)}</td>
              <td><span className={cn('insignia capitalize', ESTADO_PAGO[p.estado])}>{p.estado}</span></td>
              <td className="font-mono text-xs text-muted-foreground">{p.pago_externo_id || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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

  if (cargando) return <Cargando />;
  if (error) return <Aviso>{error}</Aviso>;
  if (!datos.certificados.length) return <Vacio titulo="Todavía no se emitieron certificados" />;
  return (
    <div className="tarjeta overflow-x-auto">
      <table className="tabla">
        <thead><tr><th>Código</th><th>Alumno</th><th>Curso</th><th>Nota</th><th>Emitido</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          {datos.certificados.map((c: any) => (
            <tr key={c.id}>
              <td className="whitespace-nowrap font-mono text-xs font-semibold"><Link to={`/verificar/${c.codigo}`} className="hover:text-accent">{c.codigo}</Link></td>
              <td>{c.nombre_alumno}<br /><span className="text-xs text-muted-foreground">{c.email}</span></td>
              <td>{c.titulo_curso}</td>
              <td>{c.nota ?? '—'}</td>
              <td className="whitespace-nowrap">{fechaCorta(c.emitido_at)}</td>
              <td>{c.revocado_at ? <span className="insignia bg-destructive/10 text-destructive" title={c.motivo_revocacion}>Revocado</span> : <span className="insignia bg-exito/10 text-exito">Válido</span>}</td>
              <td className="whitespace-nowrap text-right">
                {!c.revocado_at && <a href={`/api/certificados/${c.codigo}/pdf`} target="_blank" rel="noopener noreferrer" className="btn-fantasma btn-chico">PDF</a>}
                {c.revocado_at ? <button className="btn-fantasma btn-chico" onClick={() => restaurar(c)}>Restaurar</button> : <button className="btn-fantasma btn-chico" onClick={() => revocar(c)}>Revocar</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const PESTANAS = [
  { id: 'cursos', texto: 'Cursos', componente: Cursos },
  { id: 'alumnos', texto: 'Alumnos', componente: Alumnos },
  { id: 'pagos', texto: 'Pagos', componente: Pagos },
  { id: 'certificados', texto: 'Certificados', componente: CertificadosAdmin },
];

export default function Admin() {
  const [params, setParams] = useSearchParams();
  const activa = PESTANAS.find((p) => p.id === params.get('tab')) ?? PESTANAS[0];
  const Componente = activa.componente;

  return (
    <div className="container space-y-6 py-8">
      <h1 className="text-2xl font-bold">Administración</h1>
      <Tablero />
      <div className="flex gap-1 overflow-x-auto border-b" role="tablist">
        {PESTANAS.map((p) => (
          <button key={p.id} role="tab" aria-selected={p.id === activa.id} onClick={() => setParams({ tab: p.id })}
            className={cn('-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold', p.id === activa.id ? 'border-accent text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
            {p.texto}
          </button>
        ))}
      </div>
      <Componente />
    </div>
  );
}

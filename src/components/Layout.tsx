import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu, X, MailWarning } from 'lucide-react';
import { toast } from 'sonner';
import logoBlanco from '@/assets/logo-white.svg';
import { useSesion } from '@/lib/sesion';
import { api, mensajeDe } from '@/lib/api';
import { cn } from '@/lib/util';

function AvisoVerificacion() {
  const { usuario } = useSesion();
  const [enviando, setEnviando] = useState(false);
  if (!usuario || usuario.email_verificado) return null;

  async function reenviar() {
    setEnviando(true);
    try {
      await api('/auth/reenviar-verificacion', { metodo: 'POST' });
      toast.success(`Te enviamos un enlace nuevo a ${usuario!.email}`);
    } catch (e) {
      toast.error(mensajeDe(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="border-b border-amber-300/60 bg-amber-50 text-amber-900">
      <div className="container flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
        <MailWarning className="h-4 w-4 shrink-0" />
        <span>Confirmá tu email para poder inscribirte: te enviamos un enlace a <strong>{usuario.email}</strong>.</span>
        <button onClick={reenviar} disabled={enviando} className="font-semibold underline underline-offset-4 disabled:opacity-50">
          {enviando ? 'Enviando…' : 'Reenviar el enlace'}
        </button>
      </div>
    </div>
  );
}

export default function Layout() {
  const { usuario, salir } = useSesion();
  const [abierto, setAbierto] = useState(false);
  const lugar = useLocation();
  const navegar = useNavigate();

  useEffect(() => { setAbierto(false); window.scrollTo(0, 0); }, [lugar.pathname]);

  const enlaces = [
    { a: '/', texto: 'Cursos', fin: true },
    ...(usuario ? [{ a: '/mis-cursos', texto: 'Mis cursos' }, { a: '/certificados', texto: 'Certificados' }] : []),
    { a: '/verificar', texto: 'Verificar certificado' },
    ...(usuario?.rol === 'admin' ? [{ a: '/admin', texto: 'Administración' }] : []),
  ];
  const claseEnlace = ({ isActive }: { isActive: boolean }) =>
    cn('whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors', isActive ? 'bg-white/10 text-white' : 'text-white/75 hover:bg-white/5 hover:text-white');

  async function cerrarSesion() {
    await salir();
    navegar('/');
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 bg-navy-deep text-white">
        <div className="container flex h-16 items-center gap-6">
          <Link to="/" className="flex shrink-0 items-center gap-3" aria-label="Cursos Marco Rossi, inicio">
            <img src={logoBlanco} alt="Marco Rossi Abogado" className="h-8 w-auto" />
            <span className="hidden border-l border-white/25 pl-3 text-xs font-semibold uppercase tracking-[0.18em] text-white/80 sm:block">Cursos</span>
          </Link>

          <nav className="hidden flex-1 items-center gap-1 lg:flex">
            {enlaces.map((e) => <NavLink key={e.a} to={e.a} end={e.fin} className={claseEnlace}>{e.texto}</NavLink>)}
          </nav>

          <div className="ml-auto hidden items-center gap-2 lg:flex">
            {usuario ? (
              <>
                <NavLink to="/cuenta" className={claseEnlace}>{usuario.nombre}</NavLink>
                <button onClick={cerrarSesion} className="rounded-md p-2 text-white/75 hover:bg-white/5 hover:text-white" aria-label="Cerrar sesión" title="Cerrar sesión">
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <Link to="/ingresar" className="rounded-md px-3 py-2 text-sm font-medium text-white/85 hover:text-white">Ingresar</Link>
                <Link to="/registro" className="rounded-md bg-white px-4 py-2 text-sm font-semibold text-navy-deep hover:bg-ice">Crear cuenta</Link>
              </>
            )}
          </div>

          <button className="ml-auto rounded-md p-2 lg:hidden" onClick={() => setAbierto(!abierto)} aria-label="Menú" aria-expanded={abierto}>
            {abierto ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {abierto && (
          <nav className="border-t border-white/10 lg:hidden">
            <div className="container flex flex-col gap-1 py-3">
              {enlaces.map((e) => <NavLink key={e.a} to={e.a} end={e.fin} className={claseEnlace}>{e.texto}</NavLink>)}
              <div className="my-1 border-t border-white/10" />
              {usuario ? (
                <>
                  <NavLink to="/cuenta" className={claseEnlace}>Mi cuenta ({usuario.nombre})</NavLink>
                  <button onClick={cerrarSesion} className="rounded-md px-3 py-2 text-left text-sm font-medium text-white/75">Cerrar sesión</button>
                </>
              ) : (
                <>
                  <NavLink to="/ingresar" className={claseEnlace}>Ingresar</NavLink>
                  <NavLink to="/registro" className={claseEnlace}>Crear cuenta</NavLink>
                </>
              )}
            </div>
          </nav>
        )}
      </header>

      <AvisoVerificacion />

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t bg-card">
        <div className="container flex flex-col gap-2 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Estudio Jurídico Marco Rossi · Tucumán, Argentina</p>
          <div className="flex gap-5">
            <a href="https://www.marcorossi.com.ar" className="hover:text-foreground" target="_blank" rel="noopener noreferrer">marcorossi.com.ar</a>
            <Link to="/verificar" className="hover:text-foreground">Verificar un certificado</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

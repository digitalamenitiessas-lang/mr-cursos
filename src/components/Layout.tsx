import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ArrowUpRight, LogOut, Menu, Repeat, X, MailWarning } from 'lucide-react';
import { toast } from 'sonner';
import logoBlanco from '@/assets/logo-white.svg';
import { esCuentaDemo, useSesion } from '@/lib/sesion';
import { api, mensajeDe } from '@/lib/api';
import { cn } from '@/lib/util';
import { anotarCanal } from '@/lib/canal';

function AvisoVerificacion() {
  const { usuario, capacidades } = useSesion();
  const lugar = useLocation();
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
    <div className="container relative z-10 mb-4">
      <div className="flex animate-fade-in-up flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-soft">
        <MailWarning className="h-4 w-4 shrink-0" />
        <span>Confirmá tu email para recibir los avisos de tus cursos y poder recuperar la cuenta: te enviamos un enlace a <strong>{usuario.email}</strong>.</span>
        <button onClick={reenviar} disabled={enviando} className="font-bold underline underline-offset-4 disabled:opacity-50">
          {enviando ? 'Enviando…' : 'Reenviar el enlace'}
        </button>
        {capacidades.google && (
          <a href={`/api/auth/google?volver=${encodeURIComponent(lugar.pathname + lugar.search)}`} className="font-bold underline underline-offset-4">
            o confirmalo con Google
          </a>
        )}
      </div>
    </div>
  );
}

export default function Layout() {
  const { usuario, salir, capacidades } = useSesion();
  const [abierto, setAbierto] = useState(false);
  const [bajo, setBajo] = useState(false);
  const lugar = useLocation();
  const navegar = useNavigate();

  useEffect(() => { setAbierto(false); window.scrollTo(0, 0); }, [lugar.pathname]);
  useEffect(() => { anotarCanal(new URLSearchParams(lugar.search)); }, [lugar.search]);
  useEffect(() => {
    const alBajar = () => setBajo(window.scrollY > 24);
    alBajar();
    window.addEventListener('scroll', alBajar, { passive: true });
    return () => window.removeEventListener('scroll', alBajar);
  }, []);

  const enlaces = [
    { a: '/', texto: 'Cursos', fin: true },
    ...(usuario ? [{ a: '/mis-cursos', texto: 'Mis cursos' }, { a: '/certificados', texto: 'Certificados' }] : []),
    { a: '/verificar', texto: 'Verificar certificado' },
    ...(usuario?.rol === 'admin' ? [{ a: '/admin', texto: 'Administración' }] : []),
  ];
  const claseEnlace = ({ isActive }: { isActive: boolean }) =>
    cn('subrayado whitespace-nowrap py-2 text-[13px] font-bold tracking-tight transition-colors duration-300', isActive ? 'text-white' : 'text-white/60 hover:text-white');
  const claseMovil = ({ isActive }: { isActive: boolean }) =>
    cn('rounded-xl px-4 py-3 text-sm font-bold transition-colors', isActive ? 'bg-white/10 text-white' : 'text-white/70 hover:bg-white/5 hover:text-white');

  async function cerrarSesion() {
    await salir();
    navegar('/');
  }
  async function cambiarRol() {
    await salir();
    navegar('/ingresar');
  }

  // El aula cambia de clase sin volver a animar toda la página.
  const clavePagina = lugar.pathname.split('/').slice(0, 3).join('/');

  return (
    <div className="flex min-h-screen flex-col">
      {/* Menú flotante de vidrio: se compacta al bajar, como el del sitio del estudio. */}
      <header className="fixed left-1/2 top-3 z-50 w-[calc(100%-1.5rem)] max-w-[1240px] -translate-x-1/2">
        <div className={cn('rounded-2xl border border-white/10 bg-navy-deep/80 text-white backdrop-blur-xl transition-all duration-500', bajo ? 'shadow-strong' : 'shadow-medium')}>
          <div className={cn('flex items-center gap-8 px-4 transition-all duration-500 md:px-6', bajo ? 'h-14' : 'h-16')}>
            <Link to="/" className="flex shrink-0 items-center gap-3 transition-transform active:scale-95" aria-label="Cursos Marco Rossi, inicio">
              <img src={logoBlanco} alt="Marco Rossi Abogado" className={cn('w-auto transition-all duration-500', bajo ? 'h-7' : 'h-8')} />
              <span className="hidden border-l border-white/20 pl-3 text-[11px] font-black uppercase tracking-[0.2em] text-accent-claro sm:block">Cursos</span>
            </Link>

            <nav className="hidden flex-1 items-center gap-7 lg:flex">
              {enlaces.map((e) => <NavLink key={e.a} to={e.a} end={e.fin} className={claseEnlace}>{e.texto}</NavLink>)}
            </nav>

            <div className="ml-auto hidden items-center gap-2 lg:flex">
              {usuario ? (
                <>
                  <NavLink to="/cuenta" className="flex items-center gap-2.5 rounded-xl py-1.5 pl-1.5 pr-3 text-[13px] font-bold text-white/85 transition-colors hover:bg-white/10 hover:text-white">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#4c93b5] to-[#66accc] text-xs font-black text-navy-deep">
                      {(usuario.nombre[0] + (usuario.apellido[0] ?? '')).toUpperCase()}
                    </span>
                    {usuario.nombre}
                  </NavLink>
                  {capacidades.demo && esCuentaDemo(usuario) && (
                    <button onClick={cambiarRol} className="flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-[12px] font-bold text-accent-claro transition-all hover:bg-white/10 active:scale-95" title="Salir y elegir otro rol de prueba">
                      <Repeat className="h-3.5 w-3.5" /> Cambiar rol
                    </button>
                  )}
                  <button onClick={cerrarSesion} className="rounded-xl p-2.5 text-white/60 transition-all hover:scale-110 hover:bg-white/10 hover:text-white active:scale-95" aria-label="Cerrar sesión" title="Cerrar sesión">
                    <LogOut className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <>
                  <Link to="/ingresar" className="rounded-xl px-4 py-2 text-[13px] font-bold text-white/80 transition-colors hover:text-white">Ingresar</Link>
                  <Link to="/registro" className="group relative overflow-hidden rounded-xl bg-white px-4 py-2 text-[13px] font-black text-navy-deep transition-all duration-300 hover:scale-[1.03] hover:bg-accent-claro active:scale-95">
                    <span className="con-brillo absolute inset-0" />
                    Crear cuenta
                  </Link>
                </>
              )}
            </div>

            <button className="ml-auto rounded-xl p-2 transition-colors hover:bg-white/10 lg:hidden" onClick={() => setAbierto(!abierto)} aria-label="Menú" aria-expanded={abierto}>
              {abierto ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>

          {abierto && (
            <nav className="animate-fade-in border-t border-white/10 lg:hidden">
              <div className="flex flex-col gap-1 p-3">
                {enlaces.map((e) => <NavLink key={e.a} to={e.a} end={e.fin} className={claseMovil}>{e.texto}</NavLink>)}
                <div className="my-1 border-t border-white/10" />
                {usuario ? (
                  <>
                    <NavLink to="/cuenta" className={claseMovil}>Mi cuenta ({usuario.nombre})</NavLink>
                    {capacidades.demo && esCuentaDemo(usuario) && <button onClick={cambiarRol} className="rounded-xl px-4 py-3 text-left text-sm font-bold text-accent-claro">Cambiar rol de prueba</button>}
                    <button onClick={cerrarSesion} className="rounded-xl px-4 py-3 text-left text-sm font-bold text-white/70">Cerrar sesión</button>
                  </>
                ) : (
                  <>
                    <NavLink to="/ingresar" className={claseMovil}>Ingresar</NavLink>
                    <Link to="/registro" className="mt-1 rounded-xl bg-white px-4 py-3 text-center text-sm font-black text-navy-deep">Crear cuenta</Link>
                  </>
                )}
              </div>
            </nav>
          )}
        </div>
      </header>

      <main key={clavePagina} className="flex-1 animate-fade-in pt-24">
        <AvisoVerificacion />
        <Outlet />
      </main>

      <footer className="relative overflow-hidden bg-navy-noche text-white">
        <div className="grilla-tec-oscura mascara-abajo pointer-events-none absolute inset-0 opacity-60" aria-hidden />
        <div className="container relative grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <img src={logoBlanco} alt="Marco Rossi Abogado" className="h-10 w-auto opacity-90" />
            <p className="mt-5 max-w-sm text-sm font-medium leading-relaxed text-white/55">
              La plataforma de formación en inteligencia artificial del Estudio Jurídico Marco Rossi. Clases en video, material de estudio y certificados verificables, registrados en la blockchain de Bitcoin.
            </p>
          </div>
          <div>
            <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-accent-claro">Plataforma</h2>
            <ul className="mt-4 space-y-2.5 text-sm font-semibold text-white/65">
              <li><Link to="/" className="transition-colors hover:text-white">Cursos</Link></li>
              <li><Link to="/verificar" className="transition-colors hover:text-white">Verificar un certificado</Link></li>
              <li><Link to={usuario ? '/mis-cursos' : '/ingresar'} className="transition-colors hover:text-white">{usuario ? 'Mis cursos' : 'Ingresar'}</Link></li>
            </ul>
          </div>
          <div>
            <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-accent-claro">El estudio</h2>
            <ul className="mt-4 space-y-2.5 text-sm font-semibold text-white/65">
              <li><a href="https://www.marcorossi.com.ar" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 transition-colors hover:text-white">marcorossi.com.ar <ArrowUpRight className="h-3.5 w-3.5" /></a></li>
              <li><a href="https://www.marcorossi.com.ar/sobre-mi" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 transition-colors hover:text-white">Sobre Marco Rossi <ArrowUpRight className="h-3.5 w-3.5" /></a></li>
            </ul>
          </div>
        </div>
        <div className="container relative flex flex-col gap-3 border-t border-white/10 py-5 text-xs font-medium text-white/40 md:flex-row md:items-center md:justify-between">
          <span>© {new Date().getFullYear()} Estudio Jurídico Marco Rossi · Tucumán, Argentina</span>
          <nav className="flex flex-wrap items-center gap-x-5 gap-y-2" aria-label="Legales">
            <Link to="/terminos" className="transition-colors hover:text-white">Términos y condiciones</Link>
            <Link to="/privacidad" className="transition-colors hover:text-white">Privacidad</Link>
            <Link to="/arrepentimiento" className="rounded-full border border-white/25 px-3 py-1 font-bold text-white/75 transition-colors hover:border-white hover:text-white">Botón de arrepentimiento</Link>
            <Link to="/sorteo" className="text-white/30 transition-colors hover:text-white">Bases del sorteo</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

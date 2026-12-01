// Pantallas de cuenta: ingresar, registrarse, recuperar y restablecer contraseña, verificar email.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { BadgeCheck, CheckCircle2, Loader2, PlayCircle, Sparkles } from 'lucide-react';
import { FondoTecnico } from '@/components/efectos';
import monograma from '@/assets/monograma-blanco.svg';
import { api, mensajeDe } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { Aviso, Campo, Cargando, Sello } from '@/components/ui';

const VENTAJAS = [
  { icono: PlayCircle, texto: 'Clases en video, a tu ritmo y sin vencimiento' },
  { icono: Sparkles, texto: 'Un tutor con IA que responde con el contenido del curso' },
  { icono: BadgeCheck, texto: 'Certificado con código y QR, verificable por cualquiera' },
];

/** Pantalla partida: a la izquierda la marca sobre fondo oscuro animado, a la derecha el formulario. */
function Marco({ titulo, bajada, children }: { titulo: string; bajada?: ReactNode; children: ReactNode }) {
  return (
    <div className="container py-8 md:py-12">
      <div className="mx-auto grid max-w-5xl overflow-hidden rounded-4xl border border-foreground/10 bg-card shadow-strong lg:grid-cols-[0.9fr_1.1fr]">
        <aside className="relative hidden overflow-hidden bg-navy-deep p-10 text-white lg:flex lg:flex-col">
          <FondoTecnico />
          <img src={monograma} alt="" className="pointer-events-none absolute -bottom-12 -right-10 h-72 w-auto opacity-[0.07]" aria-hidden />
          <div className="relative">
            <span className="pildora pildora-clara">Cursos del estudio</span>
            <p className="mt-6 text-3xl font-black leading-tight">Formación jurídica con <span className="texto-degrade">certificado verificable.</span></p>
          </div>
          <ul className="relative mt-auto space-y-4 pt-10">
            {VENTAJAS.map(({ icono: Icono, texto }, i) => (
              <li key={texto} className="flex animate-fade-in-up items-start gap-3 text-sm font-semibold leading-snug text-white/80" style={{ animationDelay: `${200 + i * 120}ms` }}>
                <span className="cristal flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-accent-claro"><Icono className="h-4 w-4" /></span>
                <span className="pt-1.5">{texto}</span>
              </li>
            ))}
          </ul>
        </aside>
        <div className="animate-fade-in-up p-6 sm:p-10">
          <h1 className="text-3xl font-black leading-tight">{titulo}</h1>
          {bajada && <p className="mt-2 text-sm font-medium text-muted-foreground">{bajada}</p>}
          <div className="mt-7">{children}</div>
        </div>
      </div>
    </div>
  );
}

/** Solo se vuelve a direcciones internas: evita que un enlace armado mande a otro sitio después de ingresar. */
function destino(params: URLSearchParams): string {
  const volver = params.get('volver') || '';
  return volver.startsWith('/') && !volver.startsWith('//') ? volver : '/mis-cursos';
}

function useEnvio(accion: () => Promise<void>) {
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      await accion();
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  }
  return { error, enviando, enviar };
}

function Enviar({ enviando, children }: { enviando: boolean; children: ReactNode }) {
  return (
    <button type="submit" disabled={enviando} className="btn-primario btn-grande group w-full">
      <span className="con-brillo absolute inset-0" />{enviando && <Loader2 className="h-4 w-4 animate-spin" />} {children}
    </button>
  );
}

export function Ingresar() {
  const { usuario, cargando, recargar } = useSesion();
  const [params] = useSearchParams();
  const navegar = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { error, enviando, enviar } = useEnvio(async () => {
    await api('/auth/ingresar', { body: { email, password } });
    await recargar();
    navegar(destino(params), { replace: true });
  });

  if (cargando) return <Cargando />;
  if (usuario) return <Navigate to={destino(params)} replace />;

  return (
    <Marco titulo="Ingresar" bajada={<>¿Todavía no tenés cuenta? <Link to={`/registro?${params}`} className="enlace">Creala gratis</Link></>}>
      <form onSubmit={enviar} className="space-y-4">
        {error && <Aviso>{error}</Aviso>}
        <Campo rotulo="Email"><input className="campo" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Campo>
        <Campo rotulo="Contraseña"><input className="campo" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Campo>
        <Enviar enviando={enviando}>Ingresar</Enviar>
        <p className="text-center text-sm"><Link to="/recuperar" className="enlace">Olvidé mi contraseña</Link></p>
      </form>
    </Marco>
  );
}

export function Registro() {
  const { usuario, cargando, recargar } = useSesion();
  const [params] = useSearchParams();
  const navegar = useNavigate();
  const [f, setF] = useState({ nombre: '', apellido: '', email: '', password: '', pais: 'Argentina' });
  const cambiar = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const { error, enviando, enviar } = useEnvio(async () => {
    await api('/auth/registro', { body: f });
    await recargar();
    navegar(destino(params), { replace: true });
  });

  if (cargando) return <Cargando />;
  if (usuario && !enviando) return <Navigate to={destino(params)} replace />;

  return (
    <Marco titulo="Crear cuenta" bajada={<>¿Ya tenés cuenta? <Link to={`/ingresar?${params}`} className="enlace">Ingresá</Link></>}>
      <form onSubmit={enviar} className="space-y-4">
        {error && <Aviso>{error}</Aviso>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Nombre"><input className="campo" autoComplete="given-name" required minLength={2} value={f.nombre} onChange={cambiar('nombre')} /></Campo>
          <Campo rotulo="Apellido"><input className="campo" autoComplete="family-name" required minLength={2} value={f.apellido} onChange={cambiar('apellido')} /></Campo>
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">Escribilos como querés que figuren en tus certificados.</p>
        <Campo rotulo="Email"><input className="campo" type="email" autoComplete="email" required value={f.email} onChange={cambiar('email')} /></Campo>
        <Campo rotulo="País"><input className="campo" autoComplete="country-name" value={f.pais} onChange={cambiar('pais')} /></Campo>
        <Campo rotulo="Contraseña" ayuda="Al menos 8 caracteres.">
          <input className="campo" type="password" autoComplete="new-password" required minLength={8} value={f.password} onChange={cambiar('password')} />
        </Campo>
        <Enviar enviando={enviando}>Crear mi cuenta</Enviar>
      </form>
    </Marco>
  );
}

export function Recuperar() {
  const [email, setEmail] = useState('');
  const [enviado, setEnviado] = useState(false);
  const { error, enviando, enviar } = useEnvio(async () => {
    await api('/auth/recuperar', { body: { email } });
    setEnviado(true);
  });

  return (
    <Marco titulo="Recuperar contraseña" bajada="Te enviamos un enlace para elegir una contraseña nueva.">
      {enviado ? (
        <Aviso tipo="exito">Si hay una cuenta con <strong>{email}</strong>, en unos minutos vas a recibir el enlace. Revisá también el correo no deseado.</Aviso>
      ) : (
        <form onSubmit={enviar} className="space-y-4">
          {error && <Aviso>{error}</Aviso>}
          <Campo rotulo="Email"><input className="campo" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Campo>
          <Enviar enviando={enviando}>Enviarme el enlace</Enviar>
        </form>
      )}
      <p className="mt-4 text-center text-sm"><Link to="/ingresar" className="enlace">Volver a ingresar</Link></p>
    </Marco>
  );
}

export function Restablecer() {
  const [params] = useSearchParams();
  const { recargar } = useSesion();
  const navegar = useNavigate();
  const [password, setPassword] = useState('');
  const { error, enviando, enviar } = useEnvio(async () => {
    await api('/auth/restablecer', { body: { token: params.get('token') || '', password } });
    await recargar();
    navegar('/mis-cursos', { replace: true });
  });

  return (
    <Marco titulo="Elegí una contraseña nueva">
      <form onSubmit={enviar} className="space-y-4">
        {error && <Aviso>{error} <Link to="/recuperar" className="underline">Pedir otro enlace</Link></Aviso>}
        <Campo rotulo="Contraseña nueva" ayuda="Al menos 8 caracteres.">
          <input className="campo" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Campo>
        <Enviar enviando={enviando}>Guardar y entrar</Enviar>
      </form>
    </Marco>
  );
}

export function VerificarEmail() {
  const [params] = useSearchParams();
  const { usuario, recargar } = useSesion();
  const [estado, setEstado] = useState<'verificando' | 'ok' | 'error'>('verificando');
  const [error, setError] = useState('');
  const hecho = useRef(false);

  useEffect(() => {
    if (hecho.current) return; // el enlace sirve una sola vez: no repetir el pedido
    hecho.current = true;
    api('/auth/verificar', { body: { token: params.get('token') || '' } })
      .then(async () => { await recargar(); setEstado('ok'); })
      .catch((e) => { setError(mensajeDe(e)); setEstado('error'); });
  }, [params, recargar]);

  return (
    <Marco titulo="Confirmación de email">
      {estado === 'verificando' && <Cargando texto="Confirmando tu email…" />}
      {estado === 'ok' && (
        <div className="space-y-4 text-center">
          <Sello tipo="exito" />
          <p className="text-xl font-black">¡Email confirmado!</p>
          <Link to={usuario ? '/' : '/ingresar'} className="btn-primario w-full">{usuario ? 'Ver los cursos' : 'Ingresar'}</Link>
        </div>
      )}
      {estado === 'error' && (
        usuario?.email_verificado
          ? <Aviso tipo="exito">Tu email ya estaba confirmado. <Link to="/" className="underline">Ver los cursos</Link></Aviso>
          : <Aviso>{error}</Aviso>
      )}
    </Marco>
  );
}

// Pantallas de cuenta: ingresar, registrarse, recuperar y restablecer contraseña, verificar email.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { api, mensajeDe } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { Aviso, Campo, Cargando } from '@/components/ui';

function Marco({ titulo, bajada, children }: { titulo: string; bajada?: ReactNode; children: ReactNode }) {
  return (
    <div className="container flex justify-center py-12 sm:py-16">
      <div className="w-full max-w-md">
        <h1 className="text-2xl font-bold">{titulo}</h1>
        {bajada && <p className="mt-2 text-sm text-muted-foreground">{bajada}</p>}
        <div className="tarjeta mt-6 p-6">{children}</div>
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
    <button type="submit" disabled={enviando} className="btn-primario w-full">
      {enviando && <Loader2 className="h-4 w-4 animate-spin" />} {children}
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
          <CheckCircle2 className="mx-auto h-10 w-10 text-exito" />
          <p className="font-semibold">¡Email confirmado!</p>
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

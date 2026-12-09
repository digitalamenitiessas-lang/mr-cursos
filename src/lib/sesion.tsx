import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api } from './api';
import { Cargando } from '@/components/ui';

export interface Usuario {
  id: string;
  email: string;
  nombre: string;
  apellido: string;
  rol: 'alumno' | 'admin';
  pais: string | null;
  whatsapp?: string | null;
  email_verificado: boolean;
  recordatorios?: boolean;
  novedades?: boolean;
}

export interface Capacidades { stripe: boolean; mercadopago: boolean; simulado: boolean; ia: boolean; demo: boolean; google: boolean; transferencia: Transferencia | null }
export interface Transferencia { alias: string; cvu: string; whatsapp: string }

/** Las dos cuentas compartidas del acceso de prueba. */
export const esCuentaDemo = (u: Usuario | null) => Boolean(u?.email.endsWith('@cursos.demo'));

interface Sesion {
  usuario: Usuario | null;
  capacidades: Capacidades;
  cargando: boolean;
  recargar: () => Promise<void>;
  salir: () => Promise<void>;
}

const SIN_CAPACIDADES: Capacidades = { stripe: false, mercadopago: false, simulado: false, ia: false, demo: false, google: false, transferencia: null };
const Contexto = createContext<Sesion>({ usuario: null, capacidades: SIN_CAPACIDADES, cargando: true, recargar: async () => {}, salir: async () => {} });

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [capacidades, setCapacidades] = useState<Capacidades>(SIN_CAPACIDADES);
  const [cargando, setCargando] = useState(true);

  const recargar = useCallback(async () => {
    try {
      const d = await api('/auth/yo');
      setUsuario(d.usuario);
      setCapacidades(d.capacidades);
    } catch {
      setUsuario(null);
    } finally {
      setCargando(false);
    }
  }, []);

  const salir = useCallback(async () => {
    await api('/auth/salir', { metodo: 'POST' }).catch(() => {});
    setUsuario(null);
  }, []);

  useEffect(() => { void recargar(); }, [recargar]);

  return <Contexto.Provider value={{ usuario, capacidades, cargando, recargar, salir }}>{children}</Contexto.Provider>;
}

export const useSesion = () => useContext(Contexto);

/** Envuelve las pantallas que exigen sesión; guarda a dónde quería ir para volver después de ingresar. */
export function Privado({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  const { usuario, cargando } = useSesion();
  const lugar = useLocation();
  if (cargando) return <Cargando />;
  if (!usuario) return <Navigate to={`/ingresar?volver=${encodeURIComponent(lugar.pathname + lugar.search)}`} replace />;
  if (admin && usuario.rol !== 'admin') return <Navigate to="/" replace />;
  return <>{children}</>;
}

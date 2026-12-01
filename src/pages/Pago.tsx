import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { Aviso, Cargando, Sello } from '@/components/ui';

interface Estado { estado: 'pendiente' | 'aprobado' | 'rechazado' | 'reembolsado'; proveedor: string; slug: string; titulo: string }

/** A donde vuelve el alumno después de pagar. Le pregunta al servidor, que a su vez consulta al proveedor. */
export function PagoResultado() {
  const [params] = useSearchParams();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [error, setError] = useState<string | null>(null);
  const intentos = useRef(0);

  useEffect(() => {
    let vigente = true;
    let reloj: number | undefined;
    const consultar = async () => {
      try {
        const d = await api<Estado>('/pagos/confirmar', {
          body: {
            pago: params.get('pago') || '',
            session_id: params.get('session_id') || undefined,
            payment_id: params.get('payment_id') || params.get('collection_id') || undefined,
          },
        });
        if (!vigente) return;
        setEstado(d);
        // La acreditación puede demorar unos segundos: se reintenta un rato.
        if (d.estado === 'pendiente' && intentos.current++ < 10) reloj = window.setTimeout(consultar, 3000);
      } catch (e) {
        if (vigente) setError(mensajeDe(e));
      }
    };
    void consultar();
    return () => { vigente = false; window.clearTimeout(reloj); };
  }, [params]);

  return (
    <div className="container flex justify-center py-16">
      <div className="w-full max-w-md animate-fade-in-up rounded-4xl border border-foreground/10 bg-card p-10 text-center shadow-strong">
        {error && <Aviso>{error}</Aviso>}
        {!error && !estado && <Cargando texto="Confirmando tu pago…" />}
        {estado?.estado === 'aprobado' && (
          <>
            <Sello tipo="exito" />
            <h1 className="mt-6 text-2xl font-black">¡Pago acreditado!</h1>
            <p className="mt-2 text-sm text-muted-foreground">Ya tenés acceso a <strong>{estado.titulo}</strong>.</p>
            <Link to={`/aprender/${estado.slug}`} className="btn-primario mt-6 w-full">Empezar el curso</Link>
          </>
        )}
        {estado?.estado === 'pendiente' && (
          <>
            <Sello tipo="espera" />
            <h1 className="mt-6 text-2xl font-black">Estamos esperando la confirmación</h1>
            <p className="mt-2 text-sm text-muted-foreground">Algunos medios de pago demoran en acreditarse. Apenas se confirme vas a recibir un email y el curso va a aparecer en «Mis cursos». No hace falta que pagues de nuevo.</p>
            <Link to="/mis-cursos" className="btn-secundario mt-6 w-full">Ir a mis cursos</Link>
          </>
        )}
        {(estado?.estado === 'rechazado' || estado?.estado === 'reembolsado') && (
          <>
            <Sello tipo="error" />
            <h1 className="mt-6 text-2xl font-black">{estado.estado === 'rechazado' ? 'El pago no se completó' : 'Este pago fue reembolsado'}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{estado.estado === 'rechazado' ? 'Podés probar otra vez o con otro medio de pago.' : 'El importe fue devuelto y el acceso al curso quedó sin efecto.'}</p>
            <Link to={`/cursos/${estado.slug}`} className="btn-primario mt-6 w-full">Volver al curso</Link>
          </>
        )}
      </div>
    </div>
  );
}

/** Solo existe en desarrollo: reemplaza a la pasarela para probar el circuito sin claves. */
export function PagoSimulado() {
  const [params] = useSearchParams();
  const navegar = useNavigate();
  const [ocupado, setOcupado] = useState(false);
  const pago = params.get('pago') || '';

  async function aprobar() {
    setOcupado(true);
    try {
      await api(`/pagos/simulado/${pago}/aprobar`, { metodo: 'POST' });
      navegar(`/pago/resultado?proveedor=simulado&pago=${pago}`, { replace: true });
    } catch (e) {
      toast.error(mensajeDe(e));
      setOcupado(false);
    }
  }

  return (
    <div className="container flex justify-center py-16">
      <div className="w-full max-w-md animate-fade-in-up rounded-4xl border-2 border-dashed border-amber-400 bg-card p-10 text-center shadow-medium">
        <span className="insignia bg-amber-100 text-amber-900">Entorno de pruebas</span>
        <h1 className="mt-6 text-2xl font-black">Pasarela de pago simulada</h1>
        <p className="mt-2 text-sm text-muted-foreground">Esta pantalla ocupa el lugar de Stripe o Mercado Pago mientras no hay claves cargadas. No se cobra nada.</p>
        <div className="mt-6 flex flex-col gap-2">
          <button onClick={aprobar} disabled={ocupado} className="btn-primario">{ocupado && <Loader2 className="h-4 w-4 animate-spin" />} Simular pago aprobado</button>
          <button onClick={() => navegar(`/pago/resultado?proveedor=simulado&pago=${pago}`)} className="btn-secundario">Simular que el alumno vuelve sin pagar</button>
        </div>
      </div>
    </div>
  );
}

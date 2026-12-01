import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Award, BarChart3, Clock, CreditCard, Loader2, PlayCircle, User } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { Aviso, Cargando, Texto, useDatos } from '@/components/ui';
import { ars, duracion, usd } from '@/lib/util';
import { Portada, type CursoLista } from './Inicio';

interface Detalle extends CursoLista {
  descripcion: string;
  estado: string;
  nota_minima: number;
  modulos: Array<{ id: string; titulo: string; clases: Array<{ id: string; titulo: string; duracion_min: number }> }>;
}

function Compra({ curso, alInscribir }: { curso: Detalle; alInscribir: () => void }) {
  const { usuario, capacidades } = useSesion();
  const navegar = useNavigate();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const volver = `/ingresar?volver=${encodeURIComponent(`/cursos/${curso.slug}`)}`;

  if (curso.inscripto) {
    return <Link to={`/aprender/${curso.slug}`} className="btn-primario w-full"><PlayCircle className="h-4 w-4" /> Ir al curso</Link>;
  }
  if (!usuario) {
    return (
      <div className="space-y-2">
        <Link to={`/registro?volver=${encodeURIComponent(`/cursos/${curso.slug}`)}`} className="btn-primario w-full">Crear cuenta para {curso.es_gratis ? 'inscribirme' : 'comprar'}</Link>
        <p className="text-center text-sm text-muted-foreground">¿Ya tenés cuenta? <Link to={volver} className="enlace">Ingresá</Link></p>
      </div>
    );
  }
  if (!usuario.email_verificado) {
    return <Aviso tipo="info">Confirmá tu email con el enlace que te enviamos y vas a poder inscribirte.</Aviso>;
  }

  async function inscribirme() {
    setOcupado('gratis');
    try {
      await api(`/cursos/${curso.slug}/inscribirme`, { metodo: 'POST' });
      toast.success('¡Listo! Ya estás inscripto.');
      alInscribir();
      navegar(`/aprender/${curso.slug}`);
    } catch (e) {
      toast.error(mensajeDe(e));
      setOcupado(null);
    }
  }

  async function pagar(proveedor: string) {
    setOcupado(proveedor);
    try {
      const { url } = await api('/pagos/iniciar', { body: { slug: curso.slug, proveedor } });
      window.location.assign(url);
    } catch (e) {
      toast.error(mensajeDe(e));
      setOcupado(null);
    }
  }

  if (curso.es_gratis) {
    return (
      <button onClick={inscribirme} disabled={!!ocupado} className="btn-primario w-full">
        {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Inscribirme gratis
      </button>
    );
  }

  const conMp = capacidades.mercadopago && curso.precio_ars_centavos > 0;
  const conStripe = capacidades.stripe && curso.precio_usd_centavos > 0;
  return (
    <div className="space-y-2.5">
      {conMp && (
        <button onClick={() => pagar('mercadopago')} disabled={!!ocupado} className="btn-primario w-full flex-col !gap-0 !py-3">
          <span className="flex items-center gap-2">{ocupado === 'mercadopago' && <Loader2 className="h-4 w-4 animate-spin" />} Pagar {ars(curso.precio_ars_centavos)} con Mercado Pago</span>
          <span className="text-xs font-normal text-white/70">Desde Argentina, en pesos</span>
        </button>
      )}
      {conStripe && (
        <button onClick={() => pagar('stripe')} disabled={!!ocupado} className={`${conMp ? 'btn-secundario' : 'btn-primario'} w-full flex-col !gap-0 !py-3`}>
          <span className="flex items-center gap-2">{ocupado === 'stripe' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />} Pagar {usd(curso.precio_usd_centavos)} con tarjeta</span>
          <span className={`text-xs font-normal ${conMp ? 'text-muted-foreground' : 'text-white/70'}`}>Desde el exterior, en dólares</span>
        </button>
      )}
      {capacidades.simulado && (
        <button onClick={() => pagar('simulado')} disabled={!!ocupado} className="btn w-full border border-dashed border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100">
          Pago de prueba (solo en este entorno)
        </button>
      )}
      {!conMp && !conStripe && !capacidades.simulado && <Aviso tipo="info">La compra de este curso todavía no está habilitada. Volvé a intentar en unos días.</Aviso>}
    </div>
  );
}

export default function CursoDetalle() {
  const { slug } = useParams();
  const { usuario } = useSesion();
  const { datos, error, cargando, recargar } = useDatos(() => api<{ curso: Detalle }>(`/cursos/${slug}`), [slug, usuario?.id]);

  if (cargando && !datos) return <Cargando />;
  if (error || !datos) return <div className="container py-12"><Aviso>{error || 'Ese curso no existe.'}</Aviso></div>;
  const c = datos.curso;

  return (
    <>
      <section className="bg-navy-deep text-white">
        <div className="container py-10 sm:py-14 lg:pr-[26rem]">
          <Link to="/" className="text-sm text-white/60 hover:text-white">← Todos los cursos</Link>
          {c.estado !== 'publicado' && <p className="mt-3"><span className="insignia bg-amber-400 text-amber-950">Borrador: solo lo ve administración</span></p>}
          <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">{c.titulo}</h1>
          <p className="mt-4 max-w-2xl text-white/75">{c.descripcion_corta}</p>
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/85">
            <li className="flex items-center gap-2"><User className="h-4 w-4 text-ice" /> {c.docente}</li>
            <li className="flex items-center gap-2"><BarChart3 className="h-4 w-4 text-ice" /> Nivel {c.nivel.toLowerCase()}</li>
            <li className="flex items-center gap-2"><PlayCircle className="h-4 w-4 text-ice" /> {c.total_clases} {c.total_clases === 1 ? 'clase' : 'clases'}</li>
            {c.minutos > 0 && <li className="flex items-center gap-2"><Clock className="h-4 w-4 text-ice" /> {duracion(c.minutos)} de video</li>}
          </ul>
        </div>
      </section>

      <div className="container grid gap-8 py-10 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-10">
          {c.descripcion && (
            <section>
              <h2 className="text-xl font-bold">Sobre el curso</h2>
              <Texto className="mt-3 text-muted-foreground">{c.descripcion}</Texto>
            </section>
          )}
          <section>
            <h2 className="text-xl font-bold">Temario</h2>
            <div className="mt-4 space-y-4">
              {c.modulos.filter((m) => m.clases.length).map((m, i) => (
                <div key={m.id} className="tarjeta overflow-hidden">
                  <h3 className="border-b bg-muted/50 px-4 py-3 text-sm font-semibold">{i + 1}. {m.titulo}</h3>
                  <ul>
                    {m.clases.map((cl) => (
                      <li key={cl.id} className="flex items-center gap-3 border-b px-4 py-3 text-sm last:border-b-0">
                        <PlayCircle className="h-4 w-4 shrink-0 text-accent" />
                        <span className="flex-1">{cl.titulo}</span>
                        {cl.duracion_min > 0 && <span className="shrink-0 text-xs text-muted-foreground">{duracion(cl.duracion_min)}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="lg:-mt-52">
          <div className="tarjeta sticky top-20 overflow-hidden shadow-medium">
            <Portada curso={c} />
            <div className="space-y-4 p-5">
              <div>
                {c.es_gratis ? (
                  <p className="text-2xl font-bold text-exito">Gratis</p>
                ) : (
                  <div className="space-y-0.5">
                    {c.precio_ars_centavos > 0 && <p className="text-2xl font-bold">{ars(c.precio_ars_centavos)} <span className="text-sm font-medium text-muted-foreground">pesos</span></p>}
                    {c.precio_usd_centavos > 0 && <p className={c.precio_ars_centavos ? 'text-sm text-muted-foreground' : 'text-2xl font-bold'}>{c.precio_ars_centavos ? 'o ' : ''}{usd(c.precio_usd_centavos)} desde el exterior</p>}
                  </div>
                )}
              </div>
              <Compra curso={c} alInscribir={recargar} />
              <ul className="space-y-2 border-t pt-4 text-sm text-muted-foreground">
                <li className="flex gap-2"><PlayCircle className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> Acceso a todas las clases, sin vencimiento</li>
                <li className="flex gap-2">
                  <Award className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  {c.requiere_examen
                    ? `Certificado con QR al completar las clases y aprobar el examen final (mínimo ${c.nota_minima}/100)`
                    : 'Certificado con QR al completar todas las clases'}
                </li>
                {c.horas > 0 && <li className="flex gap-2"><Clock className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> El certificado acredita {c.horas} horas</li>}
              </ul>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}

import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Award, BarChart3, CalendarDays, Users, Video, ChevronDown, Clock, CreditCard, Infinity as Infinito, Loader2, Lock, PlayCircle, User } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { Aviso, Cargando, Texto, useDatos } from '@/components/ui';
import { Aparecer, FondoTecnico, TituloEscalonado } from '@/components/efectos';
import { ars, cn, duracion, usd } from '@/lib/util';
import { Portada, PuntoVivo, type CursoLista } from './Inicio';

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
  const volver = encodeURIComponent(`/cursos/${curso.slug}`);

  if (curso.inscripto) {
    return (
      <Link to={`/aprender/${curso.slug}`} className="btn-primario btn-grande group w-full">
        <span className="con-brillo absolute inset-0" /><PlayCircle className="h-5 w-5" /> {curso.modalidad === 'en_vivo' ? 'Ir al aula' : 'Ir al curso'}
      </Link>
    );
  }
  if (!usuario) {
    return (
      <div className="space-y-3">
        <Link to={`/registro?volver=${volver}`} className="btn-primario btn-grande group w-full">
          <span className="con-brillo absolute inset-0" />{curso.modalidad === 'en_vivo' ? 'Reservar mi lugar' : `Crear cuenta para ${curso.es_gratis ? 'inscribirme' : 'comprar'}`}
        </Link>
        <p className="text-center text-sm font-medium text-muted-foreground">¿Ya tenés cuenta? <Link to={`/ingresar?volver=${volver}`} className="enlace">Ingresá</Link></p>
      </div>
    );
  }
  if (curso.cupo_completo) {
    return <Aviso tipo="info">Se completó el cupo de este curso. Escribinos para quedar en lista de espera.</Aviso>;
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
      <button onClick={inscribirme} disabled={!!ocupado} className="btn-primario btn-grande group w-full">
        <span className="con-brillo absolute inset-0" />{ocupado ? <Loader2 className="h-5 w-5 animate-spin" /> : null} Inscribirme gratis
      </button>
    );
  }

  const conMp = capacidades.mercadopago && curso.precio_ars_centavos > 0;
  const conStripe = capacidades.stripe && curso.precio_usd_centavos > 0;
  return (
    <div className="space-y-2.5">
      {conMp && (
        <button onClick={() => pagar('mercadopago')} disabled={!!ocupado} className="btn-primario group w-full flex-col !gap-0.5 !py-3.5">
          <span className="con-brillo absolute inset-0" />
          <span className="flex items-center gap-2">{ocupado === 'mercadopago' && <Loader2 className="h-4 w-4 animate-spin" />} Pagar {ars(curso.precio_ars_centavos)} con Mercado Pago</span>
          <span className="text-xs font-medium opacity-70">Desde Argentina, en pesos</span>
        </button>
      )}
      {conStripe && (
        <button onClick={() => pagar('stripe')} disabled={!!ocupado} className={cn(conMp ? 'btn-secundario' : 'btn-primario', 'group w-full flex-col !gap-0.5 !py-3.5')}>
          <span className="flex items-center gap-2">{ocupado === 'stripe' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />} Pagar {usd(curso.precio_usd_centavos)} con tarjeta</span>
          <span className="text-xs font-medium opacity-70">Desde el exterior, en dólares</span>
        </button>
      )}
      {capacidades.simulado && (
        <button onClick={() => pagar('simulado')} disabled={!!ocupado} className="btn w-full border-2 border-dashed border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100">
          Pago de prueba (solo en este entorno)
        </button>
      )}
      {!conMp && !conStripe && !capacidades.simulado && <Aviso tipo="info">La compra de este curso todavía no está habilitada. Volvé a intentar en unos días.</Aviso>}
      <p className="flex items-center justify-center gap-1.5 pt-1 text-xs font-medium text-muted-foreground"><Lock className="h-3.5 w-3.5" /> El pago se hace en el sitio del medio de pago</p>
    </div>
  );
}

function Modulo({ modulo, numero, abiertoInicial }: { modulo: Detalle['modulos'][number]; numero: number; abiertoInicial: boolean }) {
  const [abierto, setAbierto] = useState(abiertoInicial);
  const minutos = modulo.clases.reduce((n, c) => n + c.duracion_min, 0);
  return (
    <div className={cn('overflow-hidden rounded-2xl border bg-card transition-all duration-500', abierto ? 'border-accent/30 shadow-medium' : 'shadow-soft hover:border-accent/20')}>
      <button onClick={() => setAbierto(!abierto)} aria-expanded={abierto} className="flex w-full items-center gap-4 px-5 py-4 text-left">
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-black transition-colors duration-500', abierto ? 'bg-accent text-white' : 'bg-accent/10 text-accent')}>{String(numero).padStart(2, '0')}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-black leading-tight">{modulo.titulo}</span>
          <span className="text-xs font-semibold text-muted-foreground">{modulo.clases.length} {modulo.clases.length === 1 ? 'clase' : 'clases'}{minutos ? ` · ${duracion(minutos)}` : ''}</span>
        </span>
        <ChevronDown className={cn('h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-500', abierto && 'rotate-180')} />
      </button>
      {/* El alto se anima con una grilla de 0fr a 1fr */}
      <div className={cn('grid transition-all duration-500 ease-out', abierto ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
        <ul className="overflow-hidden">
          {modulo.clases.map((cl) => (
            <li key={cl.id} className="flex items-center gap-3 border-t px-5 py-3.5 text-sm font-medium">
              <PlayCircle className="h-4 w-4 shrink-0 text-accent" />
              <span className="flex-1">{cl.titulo}</span>
              {cl.duracion_min > 0 && <span className="shrink-0 text-xs font-semibold text-muted-foreground">{duracion(cl.duracion_min)}</span>}
            </li>
          ))}
        </ul>
      </div>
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
  const modulos = c.modulos.filter((m) => m.clases.length);

  const vivo = c.modalidad === 'en_vivo';
  const datosCurso = vivo
    ? [
        ...(c.fechas_texto ? [{ icono: CalendarDays, texto: c.fechas_texto }] : []),
        { icono: Video, texto: 'En vivo por Zoom' },
        { icono: User, texto: c.docente },
        ...(c.cupo ? [{ icono: Users, texto: c.cupo_completo ? 'Cupo completo' : `Cupo de ${c.cupo} participantes` }] : []),
      ]
    : [
        { icono: User, texto: c.docente },
        { icono: BarChart3, texto: `Nivel ${c.nivel.toLowerCase()}` },
        { icono: PlayCircle, texto: `${c.total_clases} ${c.total_clases === 1 ? 'clase' : 'clases'}` },
        ...(c.minutos > 0 ? [{ icono: Clock, texto: `${duracion(c.minutos)} de video` }] : []),
      ];

  return (
    <>
      <section className="relative -mt-24 overflow-hidden bg-navy-deep pt-24 text-white">
        <FondoTecnico />
        <div className="container relative py-12 md:py-16 lg:pr-[27rem]">
          <Link to="/" className="inline-flex animate-fade-in-up items-center gap-1.5 text-sm font-bold text-white/55 transition-colors hover:text-white"><ArrowLeft className="h-4 w-4" /> Todos los cursos</Link>
          <div className="mt-5 flex animate-fade-in-up flex-wrap gap-2 retardo-1">
            {vivo
              ? <span className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-xs font-black uppercase tracking-widest text-navy-deep"><PuntoVivo /> Curso en vivo</span>
              : <span className="pildora pildora-clara">{c.es_gratis ? 'Curso gratuito' : 'Curso'}</span>}
            {c.estado !== 'publicado' && <span className="insignia bg-amber-400 text-amber-950">Borrador: solo lo ve administración</span>}
          </div>
          <h1 className="mt-5 animate-fade-in-up text-[clamp(2rem,4.6vw,3.4rem)] font-black leading-[1.08] retardo-1">{c.titulo}</h1>
          <p className="mt-5 max-w-2xl animate-fade-in-up text-base font-semibold leading-relaxed text-white/70 retardo-2 md:text-lg">{c.descripcion_corta}</p>
          <ul className="mt-8 flex animate-fade-in-up flex-wrap gap-2.5 retardo-3">
            {datosCurso.map(({ icono: Icono, texto }) => (
              <li key={texto} className="cristal flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-white/90"><Icono className="h-4 w-4 text-accent-claro" /> {texto}</li>
            ))}
          </ul>
        </div>
      </section>

      <div className="container grid gap-10 py-12 md:py-16 lg:grid-cols-[1fr_23rem]">
        <div className="min-w-0 space-y-14">
          {c.descripcion && (
            <section>
              <TituloEscalonado texto="Sobre el curso." resaltar={['curso']} claro className="text-2xl font-black md:text-3xl" />
              <Aparecer retardo={100}><Texto className="mt-4 text-base font-medium text-foreground/70">{c.descripcion}</Texto></Aparecer>
            </section>
          )}
          <section>
            <TituloEscalonado texto="Temario." resaltar={['Temario']} claro className="text-2xl font-black md:text-3xl" />
            <div className="mt-5 space-y-3">
              {modulos.map((m, i) => <Aparecer key={m.id} retardo={i * 80}><Modulo modulo={m} numero={i + 1} abiertoInicial={i === 0} /></Aparecer>)}
            </div>
          </section>
        </div>

        <aside className="lg:-mt-64">
          <div className="group sticky top-24 animate-fade-in-up overflow-hidden rounded-4xl border border-foreground/10 bg-card shadow-strong retardo-2">
            <Portada curso={c} />
            <div className="space-y-5 p-6">
              <div>
                {c.es_gratis ? (
                  <p className="text-4xl font-black text-exito">Gratis</p>
                ) : (
                  <div>
                    {c.precio_ars_centavos > 0 && <p className="text-4xl font-black leading-none">{ars(c.precio_ars_centavos)} <span className="text-sm font-bold text-muted-foreground">pesos</span></p>}
                    {c.precio_usd_centavos > 0 && <p className={c.precio_ars_centavos ? 'mt-1.5 text-sm font-semibold text-muted-foreground' : 'text-4xl font-black leading-none'}>{c.precio_ars_centavos ? 'o ' : ''}{usd(c.precio_usd_centavos)} desde el exterior</p>}
                  </div>
                )}
              </div>
              <Compra curso={c} alInscribir={recargar} />
              <ul className="space-y-3 border-t pt-5 text-sm font-medium text-foreground/70">
                {vivo ? (
                  <>
                    <li className="flex gap-3"><Video className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> En vivo por Zoom{c.fechas_texto ? `: ${c.fechas_texto}` : ''}</li>
                    <li className="flex gap-3"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> El enlace para entrar te llega por mail y queda en el aula</li>
                  </>
                ) : (
                  <li className="flex gap-3"><Infinito className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> Acceso a todas las clases, sin vencimiento</li>
                )}
                <li className="flex gap-3">
                  <Award className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  {c.requiere_examen
                    ? `Certificado con QR al completar las clases y aprobar el examen final (mínimo ${c.nota_minima}/100)`
                    : 'Certificado con QR al completar todas las clases'}
                </li>
                {c.horas > 0 && <li className="flex gap-3"><Clock className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> El certificado acredita {c.horas} horas</li>}
              </ul>
              <p className="flex items-center justify-between gap-3 rounded-xl bg-foreground/[0.04] px-4 py-3 text-[11px] font-black uppercase tracking-widest text-muted-foreground">
                Certificación en convenio con <img src="/aliados/irl1.png" alt="IRL1" className="h-7 w-auto brightness-0" />
              </p>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}

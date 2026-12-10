import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Award, BadgeCheck, Bitcoin, BookOpenCheck, CheckCircle2, ChevronDown, Clock, MonitorPlay, Newspaper, PlayCircle, QrCode, Scale, Sparkles, UserPlus, Video, CalendarDays, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { Aviso, Cargando, Vacio, useDatos } from '@/components/ui';
import { Aparecer, FondoTecnico, TituloEscalonado, seguirMouse, useInclinacion } from '@/components/efectos';
import { ars, cn, cuotasTexto, descuento, duracion, hastaDescuento, lugaresTexto, precioTexto } from '@/lib/util';
import monograma from '@/assets/monograma-blanco.svg';
import logoNavy from '@/assets/logo-navy.svg';
import EscritorioIA from '@/components/EscritorioIA';

export interface CursoLista {
  id: string;
  slug: string;
  titulo: string;
  descripcion_corta: string;
  portada_url: string | null;
  docente: string;
  nivel: string;
  horas: number;
  es_gratis: boolean;
  precio_usd_centavos: number;
  precio_ars_centavos: number;
  precio_lista_ars_centavos?: number;
  cuotas_sin_interes?: number;
  requiere_examen: boolean;
  total_clases: number;
  total_materiales?: number;
  minutos: number;
  inscripto?: boolean;
  modalidad: 'grabado' | 'en_vivo';
  fechas_texto: string;
  fecha_inicio: string | null;
  cupo: number | null;
  destacado: boolean;
  cupo_completo: boolean;
  lugares_libres: number | null;
  proximamente?: boolean;
  tiene_muestra?: boolean;
}

/** Curso en vivo que todavía no empezó (o sin fecha cargada). */
export function enVivoProximo(c: Pick<CursoLista, 'modalidad' | 'fecha_inicio'>): boolean {
  if (c.modalidad !== 'en_vivo') return false;
  if (!c.fecha_inicio) return true;
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
  return c.fecha_inicio >= hoy;
}

/** Punto rojo que late: «en vivo». */
export function PuntoVivo() {
  return (
    <span className="relative flex h-2.5 w-2.5">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
    </span>
  );
}

// Portadas generadas para los cursos sin imagen: siempre dentro de la paleta del estudio.
const PALETAS = [
  'from-[#01101e] via-[#12324a] to-[#4c93b5]',
  'from-[#0b1730] via-[#313852] to-[#6f7bc2]',
  'from-[#01101e] via-[#1d3a4a] to-[#577c8e]',
  'from-[#111a33] via-[#2b5266] to-[#66accc]',
];

/** Portada del curso; si no tiene imagen, una placa con degradé, grilla y el monograma del estudio. */
export function Portada({ curso, className }: { curso: Pick<CursoLista, 'portada_url' | 'titulo'>; className?: string }) {
  if (curso.portada_url) {
    return (
      <div className={cn('aspect-video w-full overflow-hidden', className)}>
        <img src={curso.portada_url} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
      </div>
    );
  }
  const semilla = [...curso.titulo].reduce((n, c) => n + c.charCodeAt(0), 0);
  return (
    <div className={cn('relative aspect-video w-full overflow-hidden bg-gradient-to-br', PALETAS[semilla % PALETAS.length], className)} aria-hidden>
      <div className="grilla-tec-oscura absolute inset-0 transition-transform duration-700 group-hover:scale-110" />
      <div className="absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/20 blur-3xl transition-transform duration-700 group-hover:translate-x-4 group-hover:translate-y-4" />
      <img src={monograma} alt="" className="absolute -bottom-6 -right-4 h-36 w-auto opacity-[0.13] transition-transform duration-700 group-hover:-translate-y-1.5 group-hover:scale-105" />
      <img src={monograma} alt="" className="absolute left-5 top-5 h-7 w-auto opacity-90" />
    </div>
  );
}

/** Curso anunciado: en gris y sin precio. Si tiene clase de muestra, se abre para verla. */
function TarjetaProximamente({ curso }: { curso: CursoLista }) {
  const contenido = (
    <>
      <div className="relative grayscale opacity-60 transition-all duration-700 group-hover:opacity-80">
        <Portada curso={curso} />
        {curso.tiene_muestra && (
          <span className="absolute bottom-4 right-4">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-navy-deep shadow-lg transition-transform duration-500 group-hover:scale-110"><PlayCircle className="h-7 w-7" /></span>
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-6">
        <span className="w-fit rounded-full bg-foreground/10 px-3 py-1 text-[11px] font-black uppercase tracking-widest text-foreground/55">Próximamente</span>
        <h3 className="mt-3 text-xl font-black leading-tight text-foreground/50">{curso.titulo}</h3>
        {curso.descripcion_corta && <p className="mt-2.5 line-clamp-3 flex-1 text-sm font-medium leading-relaxed text-foreground/40">{curso.descripcion_corta}</p>}
        {curso.tiene_muestra ? (
          <p className="mt-5 flex items-center justify-between border-t border-foreground/10 pt-4 text-xs font-bold text-foreground/55">
            Todavía no abrió la inscripción
            <span className="flex items-center gap-1 text-accent">Ver la presentación <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5" /></span>
          </p>
        ) : (
          <p className="mt-5 border-t border-foreground/10 pt-4 text-xs font-bold text-foreground/40">Todavía no abrió la inscripción</p>
        )}
      </div>
    </>
  );
  const clases = 'flex h-full flex-col overflow-hidden rounded-3xl border border-dashed border-foreground/15 bg-foreground/[0.03]';
  if (!curso.tiene_muestra) return <div className={cn(clases, 'cursor-default')} aria-label={`${curso.titulo}: próximamente`}>{contenido}</div>;
  return <Link to={`/cursos/${curso.slug}`} className={cn(clases, 'group transition-colors hover:border-accent/40')} aria-label={`${curso.titulo}: próximamente, ver la presentación`}>{contenido}</Link>;
}

export function TarjetaCurso({ curso }: { curso: CursoLista }) {
  const navegar = useNavigate();
  if (curso.proximamente) return <TarjetaProximamente curso={curso} />;
  const vivo = curso.modalidad === 'en_vivo';
  return (
    <Link to={curso.inscripto ? `/aprender/${curso.slug}` : `/cursos/${curso.slug}`} onMouseMove={seguirMouse} className="tarjeta-tec group flex h-full flex-col">
      <div className="relative">
        <Portada curso={curso} />
        <div className="absolute inset-x-4 bottom-4 flex items-end justify-between">
          <span className="cristal rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-widest text-white">{curso.nivel}</span>
          <span className="flex flex-col items-end gap-1">
            {descuento(curso) && (
              <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-white shadow-lg">
                {descuento(curso)!.porcentaje}% off{hastaDescuento(curso, true) ? ` hasta el ${hastaDescuento(curso, true)}` : ''} · <s className="opacity-80">{ars(descuento(curso)!.antes)}</s>
              </span>
            )}
            <span className={cn('rounded-full px-3.5 py-1.5 text-sm font-black shadow-lg', curso.es_gratis ? 'bg-emerald-400 text-emerald-950' : 'bg-white text-navy-deep')}>
              {curso.es_gratis ? 'Gratis' : precioTexto(curso).split(' · ')[0]}
            </span>
          </span>
        </div>
        {curso.modalidad === 'en_vivo' && !curso.inscripto && (
          <span className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-[11px] font-black uppercase tracking-widest text-navy-deep shadow-lg">
            <PuntoVivo /> En vivo{curso.fechas_texto ? ` · ${curso.fechas_texto}` : ''}
          </span>
        )}
        {curso.inscripto && (
          <span className="absolute left-4 top-4 inline-flex items-center gap-1 rounded-full bg-emerald-400 px-2.5 py-1 text-[11px] font-black text-emerald-950 shadow-lg">
            <CheckCircle2 className="h-3 w-3" /> Inscripto
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-6">
        <h3 className="text-xl font-black leading-tight transition-colors duration-300 group-hover:text-accent">{curso.titulo}</h3>
        <p className="mt-2.5 line-clamp-3 flex-1 text-sm font-medium leading-relaxed text-foreground/65">{curso.descripcion_corta}</p>
        {lugaresTexto(curso) && !curso.inscripto && (
          <p className="mt-3 flex items-center gap-1.5 text-sm font-black text-rose-600"><Users className="h-4 w-4" /> {lugaresTexto(curso)}{curso.cupo_completo ? '' : ` de ${curso.cupo}`}</p>
        )}
        <div className="mt-5 flex items-center justify-between border-t border-foreground/10 pt-4">
          <span className="flex items-center gap-4 text-xs font-bold text-foreground/60">
            {curso.modalidad === 'en_vivo'
              ? <span className="flex items-center gap-1.5"><Video className="h-4 w-4 text-accent" /> {curso.total_clases} {curso.total_clases === 1 ? 'clase' : 'clases'} en vivo</span>
              : <span className="flex items-center gap-1.5"><PlayCircle className="h-4 w-4 text-accent" /> {curso.total_clases} {curso.total_clases === 1 ? 'clase' : 'clases'}</span>}
            {/* En vivo, los minutos son solo los del video de muestra: en lugar de eso, el acceso a la intro. */}
            {!vivo && curso.minutos > 0 && <span className="flex items-center gap-1.5"><Clock className="h-4 w-4 text-accent" /> {duracion(curso.minutos)}</span>}
            {vivo && curso.tiene_muestra && !curso.inscripto && (
              <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); navegar(`/cursos/${curso.slug}?muestra=1`); }}
                className="flex items-center gap-1.5 rounded-full bg-accent/10 px-2.5 py-1 text-accent transition-colors hover:bg-accent hover:text-white">
                <PlayCircle className="h-4 w-4" /> Mirar intro gratis
              </button>
            )}
          </span>
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent/10 text-accent transition-all duration-500 group-hover:bg-accent group-hover:text-white">
            <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}

// Datos del docente tomados de marcorossi.com.ar (Hero.tsx del sitio).
const RESPALDO = [
  { icono: Scale, texto: 'Experiencia como relator y funcionario judicial.' },
  { icono: Award, texto: 'Especialista en Derecho Procesal Civil · Doctor Honoris Causa (Federación Iberoamericana de Abogados).' },
  { icono: Newspaper, texto: 'Entrevistado en La Gaceta, LV12 y Show Online.' },
];

const PASOS = [
  { icono: UserPlus, titulo: 'Creá tu cuenta', texto: 'Es gratis y te lleva un minuto. Con tu cuenta seguís el avance de cada curso.' },
  { icono: MonitorPlay, titulo: 'Tomá las clases', texto: 'En vivo por Zoom o en video a tu ritmo, según el curso. Todo queda en el aula de tu cuenta.' },
  { icono: Sparkles, titulo: 'Consultá al tutor', texto: 'Un asistente con inteligencia artificial responde tus dudas con el contenido del curso.' },
  { icono: BookOpenCheck, titulo: 'Obtené tu certificado', texto: 'Al completar el curso (asistiendo a los encuentros en vivo, o viendo las clases y aprobando el examen si lo tiene) se emite con código y QR, y queda registrado en Bitcoin.' },
];

/** La certificación (Fundación iRL1 y registro en Bitcoin), a la vista en las portadas de los cursos. */
export function SelloCertificacion({ className }: { className?: string }) {
  return (
    <Link to="/verificar" className={cn('group inline-flex max-w-full items-center gap-3 rounded-2xl bg-white py-2 pl-3 pr-4 text-left text-navy-deep shadow-strong transition-transform duration-300 hover:-translate-y-0.5', className)}>
      <img src="/aliados/irl1.png" alt="Fundación iRL1" width={577} height={274} className="h-9 w-auto shrink-0" />
      <span className="h-8 w-px shrink-0 bg-navy-deep/15" aria-hidden />
      <span className="leading-tight">
        <span className="block text-sm font-black">Certificado de la Fundación iRL1</span>
        <span className="mt-0.5 flex items-center gap-1 text-xs font-bold text-navy-medium"><Bitcoin className="h-3.5 w-3.5 shrink-0 text-[#F7931A]" strokeWidth={2.6} /> Registrado en la blockchain de Bitcoin</span>
      </span>
    </Link>
  );
}

/** Certificado de muestra dibujado en CSS: se inclina hacia el mouse. */
export function CertificadoMuestra() {
  const { estilo, ...eventos } = useInclinacion();
  return (
    <div className="perspectiva mx-auto w-full max-w-lg">
      <div {...eventos} style={{ transform: 'rotateY(-7deg) rotateX(4deg)', ...estilo }} className="group relative aspect-[1.414] overflow-hidden rounded-xl bg-white p-[5%] text-navy-deep shadow-[0_40px_90px_-20px_rgba(0,0,0,0.7)]">
        <div className="con-brillo absolute inset-0" />
        <div className="absolute inset-x-0 top-0 h-[3%] bg-navy-deep" />
        <div className="absolute inset-x-0 bottom-0 h-[3%] bg-navy-deep" />
        <div className="flex h-full flex-col items-center border border-ice px-[4%] py-[5%] text-center">
          <img src={logoNavy} alt="" className="h-[11%] w-auto" />
          <p className="mt-[5%] text-[clamp(7px,1.5vw,10px)] font-black uppercase tracking-[0.2em] text-accent">Certificado de finalización</p>
          <p className="mt-[3%] text-[clamp(7px,1.4vw,10px)] text-navy-medium">Se certifica que</p>
          <p className="mt-[1%] text-[clamp(14px,3.6vw,26px)] font-black leading-tight">Tu nombre</p>
          <div className="mt-[2%] h-px w-1/2 bg-ice" />
          <p className="mt-[3%] text-[clamp(7px,1.4vw,10px)] text-navy-medium">completó el curso</p>
          <div className="mt-[2%] h-[5%] w-3/5 rounded-full bg-navy-deep/10" />
          <div className="relative mt-auto flex w-full items-end justify-between">
            <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-[2px]">
              <span className="text-[clamp(4px,0.9vw,7px)] text-navy-medium">En convenio con</span>
              <img src="/aliados/irl1.png" alt="" className="h-[clamp(12px,3vw,22px)] w-auto brightness-0" />
            </div>
            <div className="text-left">
              <div className="mb-1 h-px w-24 bg-navy-medium" />
              <p className="text-[clamp(6px,1.3vw,9px)] font-black">Dr. Marco Rossi</p>
            </div>
            <div className="flex items-end gap-2">
              <div className="text-right">
                <p className="text-[clamp(5px,1.1vw,8px)] text-navy-medium">Código de verificación</p>
                <p className="text-[clamp(7px,1.5vw,11px)] font-black tracking-wide">MR-XXXXX-XXXXX</p>
              </div>
              <QrCode className="h-[clamp(28px,7vw,52px)] w-[clamp(28px,7vw,52px)]" strokeWidth={1.4} />
            </div>
          </div>
        </div>
        {/* La medalla del certificado real (server/certificados.ts, selloBitcoin). */}
        <span className="absolute right-[8%] top-[9%] flex aspect-square w-[14%] flex-col items-center justify-center rounded-full border-2 border-[#F7931A] bg-white shadow-[inset_0_0_0_3px_white,inset_0_0_0_4px_#F7931A]" title="Registro en la blockchain de Bitcoin">
          <Bitcoin className="h-[38%] w-[38%] text-[#F7931A]" strokeWidth={2.4} />
          <span className="mt-[4%] text-[clamp(4px,0.9vw,7px)] font-black tracking-wide text-navy-deep">BITCOIN</span>
        </span>
      </div>
    </div>
  );
}

/** Portada del inicio cuando hay un curso en vivo destacado: es lo primero que se ve. */
function HeroEnVivo({ curso }: { curso: CursoLista }) {
  const enlace = curso.inscripto ? `/aprender/${curso.slug}` : `/cursos/${curso.slug}`;
  const datos = [
    { icono: CalendarDays, texto: curso.fechas_texto || 'Fechas a confirmar' },
    { icono: Video, texto: 'En vivo por Zoom' },
    ...(curso.cupo ? [{ icono: Users, texto: lugaresTexto(curso) ?? `Cupo de ${curso.cupo} participantes` }] : []),
  ];
  return (
    <section className="relative -mt-24 overflow-hidden bg-navy-deep pt-24 text-white">
      <FondoTecnico />
      <div className="container relative grid items-center gap-12 py-14 md:py-20 lg:grid-cols-[1.15fr_0.85fr] lg:py-24">
        <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
          <span className="inline-flex animate-fade-in-up items-center gap-2.5 rounded-full bg-white px-4 py-2 text-xs font-black uppercase tracking-widest text-navy-deep shadow-lg">
            <PuntoVivo /> Curso en vivo{curso.fechas_texto ? ` · ${curso.fechas_texto}` : ''}
          </span>
          <h1 className="mt-6 animate-fade-in-up text-[clamp(2.2rem,5.2vw,4rem)] font-black leading-[1.05] retardo-1">
            {curso.titulo.split(':')[0]}
            {curso.titulo.includes(':') && <>:<br /><span className="texto-degrade">{curso.titulo.split(':').slice(1).join(':').trim()}</span></>}
          </h1>
          {curso.descripcion_corta && (
            <p className="mt-6 max-w-xl animate-fade-in-up text-base font-semibold leading-relaxed text-white/75 retardo-2 md:text-lg">{curso.descripcion_corta}</p>
          )}
          <ul className="mt-7 flex animate-fade-in-up flex-wrap justify-center gap-2.5 retardo-2 lg:justify-start">
            {datos.map(({ icono: Icono, texto }) => (
              <li key={texto} className="cristal flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-white/90"><Icono className="h-4 w-4 text-accent-claro" /> {texto}</li>
            ))}
          </ul>
          <SelloCertificacion className="mt-5 animate-fade-in-up retardo-2" />
          <div className="mt-9 flex w-full animate-fade-in-up flex-col items-center gap-4 retardo-3 sm:w-auto sm:items-start">
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link to={enlace} className="btn-acento btn-grande group w-full whitespace-nowrap sm:w-auto">
              <span className="con-brillo absolute inset-0" />
              {curso.inscripto ? 'Ir al aula' : curso.cupo_completo ? 'Ver el curso' : 'Reservar mi lugar'} <ArrowRight className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
            {curso.tiene_muestra && !curso.inscripto && (
              <Link to={`/cursos/${curso.slug}?muestra=1`} className="cristal group inline-flex w-full items-center justify-center gap-2 rounded-full px-6 py-3.5 text-base font-black text-white transition-colors hover:bg-white/15 sm:w-auto whitespace-nowrap">
                <PlayCircle className="h-5 w-5 text-accent-claro transition-transform duration-300 group-hover:scale-110" /> Ver la presentación gratis
              </Link>
            )}
            </div>
            {!curso.es_gratis && !curso.inscripto && (
              <span className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-lg font-black">
                {descuento(curso) && <s className="text-base font-bold text-white/50">{ars(descuento(curso)!.antes)}</s>}
                {precioTexto(curso).split(' · ')[0]}
                {descuento(curso) && <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-black uppercase tracking-wider text-white">{descuento(curso)!.porcentaje}% off{hastaDescuento(curso) ? ` hasta el ${hastaDescuento(curso)}` : ''}</span>}
                <span className="text-sm font-semibold text-white/60">· {cuotasTexto(curso) ?? 'pago con Mercado Pago'}</span>
              </span>
            )}
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-sm animate-fade-in-up retardo-3 lg:max-w-md">
          <div className="shadow-strong rounded-4xl ring-1 ring-white/10"><EscritorioIA /></div>
          <div className="absolute -bottom-5 left-1/2 flex w-max -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-full bg-white py-1.5 pl-1.5 pr-5 text-navy-deep shadow-strong">
            <img src="/equipo/marco-en-vivo.jpg" alt="" className="h-10 w-10 rounded-full object-cover object-[50%_20%]" />
            <span className="leading-tight"><span className="block text-sm font-black">Dictado por Marco Rossi</span><span className="block text-[11px] font-semibold text-navy-medium">Abogado (UNT) · DYNTEC</span></span>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Inicio() {
  const { usuario } = useSesion();
  const { datos, error, cargando } = useDatos(() => api<{ cursos: CursoLista[] }>('/cursos'), [usuario?.id]);
  const vivo = datos?.cursos
    .filter((c) => c.destacado && enVivoProximo(c))
    .sort((a, b) => (a.fecha_inicio ?? '9999').localeCompare(b.fecha_inicio ?? '9999'))[0];

  return (
    <>
      {vivo ? <HeroEnVivo curso={vivo} /> : (
      <section className="relative -mt-24 overflow-hidden bg-navy-deep pt-24 text-white">
        <FondoTecnico />
        <div className="container relative grid items-center gap-14 py-16 md:py-24 lg:grid-cols-[1.1fr_0.9fr] lg:py-28">
          <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
            <h1 className="mt-6 animate-fade-in-up text-[clamp(2.3rem,5.4vw,4.1rem)] font-black leading-[1.06] retardo-1">
              Aprendé IA con{' '}
              <span className="texto-degrade">quienes la usan todos los días.</span>
            </h1>
            <p className="mt-6 max-w-xl animate-fade-in-up text-base font-semibold leading-relaxed text-white/70 retardo-2 md:text-lg">
              Clases en video, material de estudio, un tutor que responde tus dudas y un certificado verificable con QR y registrado en la blockchain de Bitcoin.
            </p>
            <div className="mt-9 flex w-full animate-fade-in-up flex-col gap-3 retardo-3 sm:w-auto sm:flex-row">
              <a href="#cursos" className="btn-acento btn-grande group">
                <span className="con-brillo absolute inset-0" />
                Ver los cursos <ArrowRight className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1" />
              </a>
              <Link to={usuario ? '/mis-cursos' : '/registro'} className="btn-cristal btn-grande">{usuario ? 'Ir a mis cursos' : 'Crear cuenta gratis'}</Link>
            </div>
            <ul className="mt-9 flex animate-fade-in-up flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-semibold text-white/60 retardo-4 lg:justify-start">
              <li className="flex items-center gap-2"><PlayCircle className="h-4 w-4 text-accent-claro" /> Acceso sin vencimiento</li>
              <li className="flex items-center gap-2"><Bitcoin className="h-4 w-4 text-accent-claro" /> Certificado registrado en Bitcoin</li>
              <li className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-accent-claro" /> Tutor con IA</li>
            </ul>
          </div>

          {/* Quién dicta, con datos del sitio del estudio */}
          <div className="relative mx-auto w-full max-w-md animate-fade-in-up retardo-3 lg:max-w-none">
            <figure className="cristal overflow-hidden rounded-4xl shadow-strong">
              <div className="relative aspect-[3/2] overflow-hidden">
                <img src="/equipo/marco.webp" alt="Marco Rossi, abogado, director del estudio" width={1024} height={683} className="h-full w-full object-cover" />
                <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-6">
                  <p className="text-xl font-black leading-tight">Marco Rossi</p>
                  <p className="text-sm font-semibold text-white/85">Abogado · Director del estudio</p>
                </figcaption>
              </div>
              <ul className="flex flex-col gap-3 p-6 sm:pb-10">
                {RESPALDO.map(({ icono: Icono, texto }) => (
                  <li key={texto} className="flex items-start gap-3 text-sm font-medium leading-snug text-white/75">
                    <Icono className="mt-0.5 h-[18px] w-[18px] shrink-0 text-accent-claro" aria-hidden /> <span>{texto}</span>
                  </li>
                ))}
              </ul>
            </figure>

            <div className="absolute -left-6 top-10 hidden animate-float items-center gap-3 rounded-2xl bg-white p-3.5 pr-5 text-navy-deep shadow-strong sm:flex">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-600"><Bitcoin className="h-5 w-5" /></span>
              <span className="text-xs font-black leading-tight">Certificado<br /><span className="font-semibold text-navy-medium">registrado en Bitcoin</span></span>
            </div>
            <div className="absolute -bottom-6 -right-5 hidden animate-float-lento items-center gap-3 rounded-2xl bg-white p-3.5 pr-5 text-navy-deep shadow-strong [animation-delay:1.5s] sm:flex">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-700"><Sparkles className="h-5 w-5" /></span>
              <span className="text-xs font-black leading-tight">Tutor con IA<br /><span className="font-semibold text-navy-medium">en cada curso</span></span>
            </div>
          </div>
        </div>

        <a href="#cursos" className="absolute bottom-5 left-1/2 hidden -translate-x-1/2 animate-bounce text-white/40 transition-colors hover:text-white lg:block" aria-label="Bajar a los cursos">
          <ChevronDown className="h-6 w-6" />
        </a>
      </section>
      )}

      {/* Cursos */}
      <section id="cursos" className="relative scroll-mt-20 overflow-hidden py-20 md:py-28">
        <div className="grilla-tec mascara-abajo pointer-events-none absolute inset-0" aria-hidden />
        <div className="container relative">
          <div className="mb-12 max-w-3xl">
            <TituloEscalonado texto="Cursos disponibles." resaltar={['disponibles']} claro className="text-4xl font-black leading-tight md:text-5xl lg:text-6xl" />
            <Aparecer retardo={150}>
              <p className="mt-5 text-lg font-medium leading-relaxed text-foreground/65">Elegí por dónde empezar. Los cursos gratuitos solo piden una cuenta.</p>
            </Aparecer>
          </div>

          {cargando && !datos && <Cargando />}
          {error && <Aviso>{error}</Aviso>}
          {datos && datos.cursos.length === 0 && <Vacio titulo="Todavía no hay cursos publicados">Estamos preparando los primeros. Volvé pronto.</Vacio>}
          {datos && datos.cursos.length > 0 && (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {[...datos.cursos].sort((a, b) => Number(b.id === vivo?.id) - Number(a.id === vivo?.id)).map((c, i) => <Aparecer key={c.id} retardo={i * 90}><TarjetaCurso curso={c} /></Aparecer>)}
            </div>
          )}
        </div>
      </section>

      {/* Cómo funciona */}
      <section className="relative border-y border-foreground/5 bg-card py-20 md:py-28">
        <div className="container">
          <div className="mb-12 max-w-3xl">
            <Aparecer><span className="pildora">Cómo funciona</span></Aparecer>
            <TituloEscalonado texto="De la primera clase al certificado." resaltar={['certificado']} claro className="mt-5 text-3xl font-black leading-tight md:text-5xl" />
          </div>
          <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PASOS.map(({ icono: Icono, titulo, texto }, i) => (
              <Aparecer as="li" key={titulo} retardo={i * 100}>
                <div onMouseMove={seguirMouse} className="tarjeta-tec group h-full p-7">
                  <div className="flex items-center justify-between">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/10 text-accent transition-all duration-500 group-hover:rotate-3 group-hover:scale-110 group-hover:bg-accent group-hover:text-white">
                      <Icono className="h-6 w-6" />
                    </span>
                    <span className="text-5xl font-black text-foreground/[0.07] transition-colors duration-500 group-hover:text-accent/20">0{i + 1}</span>
                  </div>
                  <h3 className="mt-5 text-lg font-black leading-tight">{titulo}</h3>
                  <p className="mt-2 text-sm font-medium leading-relaxed text-foreground/65">{texto}</p>
                </div>
              </Aparecer>
            ))}
          </ol>
        </div>
      </section>

      {/* Certificado */}
      <section className="relative overflow-hidden bg-navy-deep py-20 text-white md:py-28">
        <FondoTecnico />
        <div className="container relative grid items-center gap-14 lg:grid-cols-2">
          <div>
            <Aparecer><span className="pildora pildora-clara">Certificados</span></Aparecer>
            <TituloEscalonado texto="Un certificado que se puede comprobar." resaltar={['comprobar']} className="mt-5 text-3xl font-black leading-tight md:text-5xl" />
            <Aparecer retardo={150}>
              <p className="mt-6 max-w-lg text-base font-medium leading-relaxed text-white/70 md:text-lg">
                La certificación la emite el estudio junto con la <strong className="text-white">Fundación iRL1</strong>. Cada certificado lleva un código único y un QR. Quien lo recibe lo escanea y ve, en el sitio del estudio, a nombre de quién se emitió, por qué curso y en qué fecha.
              </p>
              <p className="mt-4 max-w-lg text-base font-medium leading-relaxed text-white/70 md:text-lg">
                Además, queda <strong className="text-white">registrado en la blockchain de Bitcoin</strong>: una constancia pública de que existe con esos datos desde esa fecha, que nadie puede alterar, ni siquiera el estudio, y que se comprueba sin depender de nosotros.
              </p>
            </Aparecer>
            <ul className="mt-7 space-y-3">
              {['Se emite solo, apenas cumplís los requisitos del curso', 'En PDF, listo para descargar o compartir', 'La verificación es pública: no hace falta tener cuenta', 'A la blockchain va solo una huella digital: ningún dato tuyo'].map((t, i) => (
                <Aparecer as="li" key={t} retardo={200 + i * 90} className="flex items-start gap-3 text-sm font-semibold text-white/80">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-accent-claro" /> {t}
                </Aparecer>
              ))}
            </ul>
            <Aparecer retardo={450}>
              <div className="cristal mt-8 inline-flex items-center gap-5 rounded-2xl px-5 py-4">
                <span className="text-[11px] font-black uppercase leading-snug tracking-widest text-white/60">Certificación de<br />la Fundación</span>
                <span className="h-9 w-px bg-white/15" aria-hidden />
                <img src="/aliados/irl1.png" alt="Fundación iRL1" width={577} height={274} loading="lazy" className="h-11 w-auto" />
              </div>
            </Aparecer>
            <Aparecer retardo={500}>
              <Link to="/verificar" className="btn-cristal mt-6"><QrCode className="h-4 w-4" /> Verificar un certificado</Link>
            </Aparecer>
          </div>
          <Aparecer retardo={200}><CertificadoMuestra /></Aparecer>
        </div>
      </section>

      {/* Cierre */}
      {!usuario && (
        <section className="container py-20 md:py-24">
          <Aparecer>
            <div className="relative overflow-hidden rounded-4xl bg-gradient-to-br from-[#01101e] via-[#12324a] to-[#3c7998] px-6 py-14 text-center text-white shadow-strong md:px-16 md:py-20">
              <div className="grilla-tec-oscura pointer-events-none absolute inset-0" aria-hidden />
              <img src={monograma} alt="" className="pointer-events-none absolute -right-10 -top-10 h-72 w-auto opacity-[0.06]" aria-hidden />
              <h2 className="relative mx-auto max-w-2xl text-3xl font-black leading-tight md:text-5xl">Empezá hoy. Crear la cuenta es gratis.</h2>
              <p className="relative mx-auto mt-4 max-w-xl font-medium text-white/70">Con tu cuenta podés inscribirte a los cursos gratuitos, comprar los pagos y guardar tu avance.</p>
              <Link to="/registro" className="btn-grande group relative mt-8 inline-flex items-center gap-2 overflow-hidden bg-white font-black text-navy-deep transition-all duration-300 hover:scale-[1.03] hover:bg-accent-claro active:scale-95">
                <span className="con-brillo absolute inset-0" />
                Crear mi cuenta <ArrowRight className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1" />
              </Link>
            </div>
          </Aparecer>
        </section>
      )}
    </>
  );
}

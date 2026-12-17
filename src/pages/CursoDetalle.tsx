import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowDown, Award, BarChart3, Bitcoin, CalendarDays, Users, Video, ChevronDown, Clock, CreditCard, Infinity as Infinito, Loader2, Lock, PlayCircle, User, ShieldCheck, MessagesSquare, Mail, Check, RotateCcw, Eye, Landmark, Copy, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { api, mensajeDe } from '@/lib/api';
import { useSesion, type Transferencia } from '@/lib/sesion';
import { Aviso, Campo, Cargando, Texto, useDatos } from '@/components/ui';
import { Estrellas, MOTIVO_WHATSAPP, Ventana } from '@/components/alumno';
import VideoPropio from '@/components/VideoPropio';
import { Aparecer, FondoTecnico, TituloEscalonado } from '@/components/efectos';
import { ars, cn, cuotasTexto, descuento, duracion, hastaDescuento, lugaresTexto, usd } from '@/lib/util';
import { canalDeLaVisita, canalGuardado, enNavegadorDeApp } from '@/lib/canal';
import { CertificadoMuestra, Portada, PuntoVivo, SelloCertificacion, type CursoLista } from './Inicio';

interface Detalle extends CursoLista {
  descripcion: string;
  para_quien?: string;
  estado: string;
  nota_minima: number;
  horas_vivo?: number;
  modulos: Array<{ id: string; titulo: string; clases: ClaseTemario[] }>;
}
interface ClaseTemario { id: string; titulo: string; duracion_min: number; vista_previa: boolean; video_id: string | null; subtitulos: boolean }
interface Opiniones { cantidad: number; promedio: number | null; opiniones: Array<{ id: string; estrellas: number; texto: string; autor: string; created_at: string }> }

// Antecedentes del docente, tal como los pasó Marco (08/12/2026).
const ANTECEDENTES_MARCO = [
  'Abogado (UNT).',
  'Doctor Honoris Causa por la Federación Iberoamericana de Abogados.',
  'Primer Director de Inteligencia Artificial de un municipio en Argentina (San Miguel de Tucumán).',
  'Director del Laboratorio de IA, Innovación y Transformación Digital «DYNTEC» (UNT), donde se desarrolló ALI, el primer agente de IA en una legislatura argentina.',
  'Profesor por concurso en Derecho de las Nuevas Tecnologías (UNT) y director de más de 5 diplomaturas en IA generativa y Derecho, desde 2023.',
  'Posgraduado en Metaverso, Gaming y Web 3.0 (UBA).',
  'Ex relator y funcionario judicial (Poder Judicial de Tucumán).',
  'Coordinador del Seminario de Investigación de la Universidad Evangélica de El Salvador y de la Revista de Derecho y Tecnología (Rubinzal-Culzoni).',
  'Fundador de Digital Amenities, startup de desarrollo de software con IA.',
  'Autor de «Justicia algorítmica» y coautor de más de 5 libros sobre tecnologías emergentes.',
  'Conferencista nacional e internacional.',
];

function QuienLoDicta() {
  return (
    <section>
      <TituloEscalonado texto="Quién lo dicta." resaltar={['dicta']} claro className="text-2xl font-black md:text-3xl" />
      <Aparecer retardo={100}>
        <div className="mt-5 overflow-hidden rounded-3xl border bg-card shadow-soft sm:grid sm:grid-cols-[13rem_1fr]">
          <img src="/equipo/marco-en-vivo.jpg" alt="Marco Rossi" loading="lazy" className="h-64 w-full object-cover object-[50%_25%] sm:h-full" />
          <div className="p-6">
            <p className="text-xl font-black leading-tight">Marco Rossi</p>
            <p className="text-sm font-semibold text-accent">Abogado · Director del estudio</p>
            <ul className="mt-4 space-y-2 text-sm font-medium leading-snug text-foreground/75">
              {ANTECEDENTES_MARCO.map((t) => <li key={t} className="flex gap-2.5"><Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> <span>{t}</span></li>)}
            </ul>
          </div>
        </div>
      </Aparecer>
    </section>
  );
}

function Bloque({ titulo, resaltar, children }: { titulo: string; resaltar: string; children: ReactNode }) {
  return (
    <section>
      <TituloEscalonado texto={titulo} resaltar={[resaltar]} claro className="text-2xl font-black md:text-3xl" />
      <Aparecer retardo={100}><div className="mt-4">{children}</div></Aparecer>
    </section>
  );
}

function Compra({ curso, alInscribir }: { curso: Detalle; alInscribir: () => void }) {
  const { usuario, capacidades } = useSesion();
  const navegar = useNavigate();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [whatsapp, setWhatsapp] = useState('');
  // Enlace personal de beca del sorteo: /cursos/<slug>?beca=CODIGO. El servidor valida el código y fija el monto.
  // El código se recuerda en el dispositivo: si confirma el mail o vuelve desde «Mis cursos», entra sin el ?beca.
  const [params] = useSearchParams();
  const claveBeca = `beca:${curso.slug}`;
  const [beca, setBeca] = useState(() => {
    const enEnlace = (params.get('beca') || '').trim().toUpperCase().slice(0, 40);
    try { if (enEnlace) localStorage.setItem(claveBeca, enEnlace); return enEnlace || localStorage.getItem(claveBeca) || ''; } catch { return enEnlace; }
  });
  const [codigoManual, setCodigoManual] = useState('');
  const [pideCodigo, setPideCodigo] = useState(false);
  // Qué da el código (gratis o cuánto se paga), para mostrarlo antes de pagar.
  const [infoBeca, setInfoBeca] = useState<{ gratis: boolean; monto_ars_centavos: number } | null>(null);
  const [becaInvalida, setBecaInvalida] = useState<string | null>(null);
  useEffect(() => {
    setInfoBeca(null); setBecaInvalida(null);
    if (!beca) return;
    api<{ gratis: boolean; monto_ars_centavos: number }>(`/becas/${encodeURIComponent(beca)}?curso=${curso.slug}`)
      .then(setInfoBeca).catch((e) => setBecaInvalida(mensajeDe(e)));
  }, [beca, curso.slug]);
  function aplicarCodigo() {
    const c = codigoManual.trim().toUpperCase().slice(0, 40);
    if (!c) return;
    try { localStorage.setItem(claveBeca, c); } catch { /* sin almacenamiento: vale para esta visita */ }
    setBeca(c);
  }
  const volver = encodeURIComponent(`/cursos/${curso.slug}${beca ? `?beca=${beca}` : ''}`);
  // En los cursos en vivo pedimos el WhatsApp antes de pagar (si la cuenta todavía no lo tiene).
  const pideWhatsapp = curso.modalidad === 'en_vivo' && !usuario?.whatsapp;

  if (curso.inscripto) {
    return (
      <Link to={`/aprender/${curso.slug}`} className="btn-primario btn-grande group w-full">
        <span className="con-brillo absolute inset-0" /><PlayCircle className="h-5 w-5" /> {curso.modalidad === 'en_vivo' ? 'Ir al aula' : 'Ir al curso'}
      </Link>
    );
  }
  if (!usuario) return <CuentaRapida curso={curso} volver={volver} />;
  if (curso.cupo_completo) {
    return <Aviso tipo="info">Se completó el cupo de este curso. Escribinos para quedar en lista de espera.</Aviso>;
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
    if (pideWhatsapp && whatsapp.replace(/\D/g, '').length < 10) {
      toast.error('Dejanos tu WhatsApp con código de área, por ejemplo 381 555 1234.');
      document.getElementById('compra-whatsapp')?.focus();
      return;
    }
    setOcupado(proveedor);
    try {
      const { url } = await api('/pagos/iniciar', { body: { slug: curso.slug, proveedor, ...(pideWhatsapp ? { whatsapp } : {}), ...(beca ? { beca } : {}) } });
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
      {pideWhatsapp && (
        <div className="space-y-1.5 pb-1">
          <label htmlFor="compra-whatsapp" className="text-sm font-bold">Tu WhatsApp</label>
          <input id="compra-whatsapp" className="campo" type="tel" inputMode="tel" autoComplete="tel" placeholder="Ej.: 381 555 1234" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
          <p className="text-xs font-medium text-muted-foreground">{MOTIVO_WHATSAPP}</p>
        </div>
      )}
      {beca && (
        <>
          {becaInvalida ? <Aviso>{becaInvalida}</Aviso> : (
            <Aviso tipo="info">Tu código: <strong>{beca}</strong>. {!infoBeca ? 'Revisando…' : infoBeca.gratis ? 'Quedás inscripto al instante, sin pagar.' : <>Pagás <strong>{ars(infoBeca.monto_ars_centavos)}</strong> con Mercado Pago y quedás inscripto.</>}</Aviso>
          )}
          <button onClick={() => pagar('mercadopago')} disabled={!!ocupado || !!becaInvalida} className="btn-primario btn-grande group w-full">
            <span className="con-brillo absolute inset-0" />{ocupado ? <Loader2 className="h-5 w-5 animate-spin" /> : <Award className="h-5 w-5" />} {infoBeca && !infoBeca.gratis ? `Pagar ${ars(infoBeca.monto_ars_centavos)} con Mercado Pago` : 'Usar mi beca'}
          </button>
          <button type="button" onClick={() => { try { localStorage.removeItem(claveBeca); } catch { /* nada */ } setBeca(''); setPideCodigo(true); }} className="enlace w-full text-center text-xs font-bold">Cambiar el código</button>
        </>
      )}
      {!beca && (pideCodigo ? (
        <div className="flex gap-2">
          <input className="campo" placeholder="Código" autoCapitalize="characters" value={codigoManual} onChange={(e) => setCodigoManual(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') aplicarCodigo(); }} />
          <button type="button" onClick={aplicarCodigo} className="btn-secundario shrink-0">Aplicar</button>
        </div>
      ) : (
        <button type="button" onClick={() => setPideCodigo(true)} className="enlace w-full text-center text-sm font-bold">Tengo un código</button>
      ))}
      {conMp && !beca && (
        <button onClick={() => pagar('mercadopago')} disabled={!!ocupado} className="btn-primario group w-full flex-col !gap-0.5 !py-3.5">
          <span className="con-brillo absolute inset-0" />
          <span className="flex items-center gap-2">{ocupado === 'mercadopago' && <Loader2 className="h-4 w-4 animate-spin" />} Pagar {ars(curso.precio_ars_centavos)} con Mercado Pago</span>
          <span className="text-xs font-medium opacity-70">Desde Argentina, en pesos</span>
        </button>
      )}
      {conStripe && !beca && (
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
      {capacidades.transferencia && !beca && curso.precio_ars_centavos > 0 && (
        <PagoTransferencia curso={curso} datos={capacidades.transferencia} email={usuario.email} />
      )}
      {!conMp && !conStripe && !capacidades.simulado && !capacidades.transferencia && <Aviso tipo="info">La compra de este curso todavía no está habilitada. Volvé a intentar en unos días.</Aviso>}
      <p className="flex items-center justify-center gap-1.5 pt-1 text-xs font-medium text-muted-foreground"><Lock className="h-3.5 w-3.5" /> El pago se hace en el sitio del medio de pago</p>
    </div>
  );
}

/** Transferencia al alias o CVU; el comprobante va por WhatsApp y la inscripción la completa el estudio. */
function PagoTransferencia({ curso, datos, email }: { curso: Detalle; datos: Transferencia; email: string }) {
  const [abierto, setAbierto] = useState(false);
  const monto = ars(curso.precio_ars_centavos);
  const numero = datos.whatsapp.replace(/^549/, '');
  const visible = numero.length === 10 ? `${numero.slice(0, 3)} ${numero.slice(3, 6)}-${numero.slice(6)}` : numero;
  const mensaje = `Hola, te mando el comprobante de la transferencia de ${monto} para inscribirme en «${curso.titulo}». El email de mi cuenta es ${email}.`;
  const copiar = (texto: string, que: string) => {
    void navigator.clipboard?.writeText(texto).then(() => toast.success(`${que} copiado`), () => toast.error('No se pudo copiar'));
  };
  if (!abierto) {
    return (
      <button onClick={() => setAbierto(true)} className="btn-secundario w-full flex-col !gap-0.5 !py-3.5">
        <span className="flex items-center gap-2"><Landmark className="h-4 w-4" /> Pagar {monto} por transferencia</span>
        <span className="text-xs font-medium opacity-70">Alias o CVU, y el comprobante por WhatsApp</span>
      </button>
    );
  }
  return (
    <div className="space-y-3 rounded-2xl border border-foreground/10 bg-card p-4 text-sm">
      <p className="font-bold">Transferí {monto} a esta cuenta:</p>
      {[['Alias', datos.alias], ['CVU', datos.cvu]].filter(([, v]) => v).map(([etiqueta, valor]) => (
        <div key={etiqueta} className="flex items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2">
          <span className="min-w-0"><span className="block text-xs font-semibold text-muted-foreground">{etiqueta}</span><span className="block break-all font-mono font-bold">{valor}</span></span>
          <button type="button" onClick={() => copiar(valor!, etiqueta!)} className="shrink-0 rounded-lg p-2 hover:bg-foreground/5" aria-label={`Copiar ${etiqueta}`}><Copy className="h-4 w-4" /></button>
        </div>
      ))}
      <p className="font-medium text-muted-foreground">Después mandá el comprobante por WhatsApp al <strong className="text-foreground">{visible}</strong> para completar tu inscripción. Te avisamos por mail cuando quede confirmada.</p>
      <a href={`https://wa.me/${datos.whatsapp}?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noreferrer" className="btn-primario w-full">
        <MessageCircle className="h-4 w-4" /> Mandar el comprobante por WhatsApp
      </a>
    </div>
  );
}

/** Sin cuenta: se crea en el mismo lugar (o con Google) y aparecen enseguida los botones de pago. */
function CuentaRapida({ curso, volver }: { curso: Detalle; volver: string }) {
  const { recargar, capacidades } = useSesion();
  const [abierto, setAbierto] = useState(false);
  const [f, setF] = useState({ nombre: '', apellido: '', email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const cambiar = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const accion = curso.modalidad === 'en_vivo' ? 'reservar tu lugar' : curso.es_gratis ? 'inscribirte' : 'comprar';
  useEffect(() => {
    const abrir = () => setAbierto(true);
    window.addEventListener('abrir-compra', abrir);
    return () => window.removeEventListener('abrir-compra', abrir);
  }, []);

  async function crear(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      await api('/auth/registro', { body: { ...f, pais: 'Argentina', canal: canalGuardado() ?? undefined } });
      await recargar();
      toast.success(curso.es_gratis ? 'Cuenta creada. Ya podés inscribirte.' : 'Cuenta creada. Elegí cómo pagar.');
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  }

  if (!abierto) {
    return (
      <div className="space-y-3">
        <button type="button" onClick={() => setAbierto(true)} className="btn-primario btn-grande group w-full">
          <span className="con-brillo absolute inset-0" />{curso.modalidad === 'en_vivo' ? 'Reservar mi lugar' : curso.es_gratis ? 'Inscribirme gratis' : 'Comprar el curso'}
        </button>
        <p className="text-center text-sm font-medium text-muted-foreground">¿Ya tenés cuenta? <Link to={`/ingresar?volver=${volver}`} className="enlace">Ingresá</Link></p>
      </div>
    );
  }
  return (
    <form onSubmit={crear} className="space-y-3">
      <p className="text-sm font-bold">Para {accion}, creá tu cuenta en un paso:</p>
      {capacidades.google && !enNavegadorDeApp() && (
        <a href={`/api/auth/google?volver=${volver}`} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-foreground/15 bg-white px-4 py-3 text-sm font-bold text-[#1f1f1f] shadow-sm hover:border-foreground/30">
          <svg viewBox="0 0 48 48" className="h-4 w-4" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
          Continuar con Google
        </a>
      )}
      {error && <Aviso>{error}</Aviso>}
      <div className="grid grid-cols-2 gap-2">
        <Campo rotulo="Nombre"><input className="campo" autoComplete="given-name" required minLength={2} value={f.nombre} onChange={cambiar('nombre')} /></Campo>
        <Campo rotulo="Apellido"><input className="campo" autoComplete="family-name" required minLength={2} value={f.apellido} onChange={cambiar('apellido')} /></Campo>
      </div>
      <Campo rotulo="Email"><input className="campo" type="email" autoComplete="email" required value={f.email} onChange={cambiar('email')} /></Campo>
      <Campo rotulo="Contraseña" ayuda="Al menos 8 caracteres."><input className="campo" type="password" autoComplete="new-password" required minLength={8} value={f.password} onChange={cambiar('password')} /></Campo>
      <button type="submit" disabled={enviando} className="btn-primario w-full">{enviando && <Loader2 className="h-4 w-4 animate-spin" />} Crear cuenta y seguir</button>
      <p className="text-center text-xs text-muted-foreground">El nombre y el apellido salen en tu certificado. ¿Ya tenés cuenta? <Link to={`/ingresar?volver=${volver}`} className="enlace">Ingresá</Link></p>
    </form>
  );
}

function Opiniones({ slug }: { slug: string }) {
  const { datos } = useDatos(() => api<Opiniones>(`/cursos/${slug}/opiniones`), [slug]);
  if (!datos || datos.cantidad === 0) return null;
  return (
    <Bloque titulo="Qué dicen quienes lo hicieron." resaltar="dicen">
      <p className="flex items-center gap-3 text-sm font-bold text-foreground/70">
        <span className="text-3xl font-black text-foreground">{datos.promedio?.toLocaleString('es-AR')}</span>
        <Estrellas valor={datos.promedio ?? 0} tam="h-5 w-5" /> {datos.cantidad} {datos.cantidad === 1 ? 'opinión' : 'opiniones'}
      </p>
      {datos.opiniones.length > 0 && (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {datos.opiniones.map((o) => (
            <figure key={o.id} className="rounded-2xl border bg-card p-5 shadow-soft">
              <Estrellas valor={o.estrellas} />
              <blockquote className="mt-2 text-sm font-medium leading-relaxed text-foreground/75">«{o.texto}»</blockquote>
              <figcaption className="mt-3 text-xs font-bold text-muted-foreground">{o.autor}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </Bloque>
  );
}

function Modulo({ modulo, numero, abiertoInicial, alVer, vivo }: { modulo: Detalle['modulos'][number]; numero: number; abiertoInicial: boolean; alVer: (c: ClaseTemario) => void; vivo: boolean }) {
  const [abierto, setAbierto] = useState(abiertoInicial);
  const minutos = modulo.clases.reduce((n, c) => n + c.duracion_min, 0);
  return (
    <div className={cn('overflow-hidden rounded-2xl border bg-card transition-all duration-500', abierto ? 'border-accent/30 shadow-medium' : 'shadow-soft hover:border-accent/20')}>
      <button onClick={() => setAbierto(!abierto)} aria-expanded={abierto} className="flex w-full items-center gap-4 px-5 py-4 text-left">
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-black transition-colors duration-500', abierto ? 'bg-accent text-white' : 'bg-accent/10 text-accent')}>{String(numero).padStart(2, '0')}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-black leading-tight">{modulo.titulo}</span>
          <span className="text-xs font-semibold text-muted-foreground">{modulo.clases.length} {vivo ? (modulo.clases.length === 1 ? 'tema y material' : 'temas y material') : (modulo.clases.length === 1 ? 'clase' : 'clases')}{minutos && !vivo ? ` · ${duracion(minutos)}` : ''}</span>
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
              {cl.vista_previa && cl.video_id && (
                <button type="button" onClick={() => alVer(cl)} className="flex shrink-0 items-center gap-1 rounded-full bg-accent/10 px-2.5 py-1 text-xs font-black text-accent hover:bg-accent/20">
                  <Eye className="h-3.5 w-3.5" /> Ver gratis
                </button>
              )}
              {cl.duracion_min > 0 && <span className="shrink-0 text-xs font-semibold text-muted-foreground">{duracion(cl.duracion_min)}</span>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Lleva al bloque de compra (en el celular queda al final de la página). */
/** En el celular la compra queda al final: el precio y el botón también van en la portada. */
function PrecioEnPortada({ curso, rebaja }: { curso: Detalle; rebaja: ReturnType<typeof descuento> }) {
  if (curso.es_gratis) return null;
  return (
    <div className="mt-7 flex animate-fade-in-up flex-wrap items-center gap-x-4 gap-y-3 retardo-3 lg:hidden">
      <p className="leading-tight">
        {rebaja && <s className="mr-2 text-base font-bold text-white/60">{ars(rebaja.antes)}</s>}
        <span className="text-2xl font-black">{curso.precio_ars_centavos > 0 ? ars(curso.precio_ars_centavos) : usd(curso.precio_usd_centavos)}</span>
        {rebaja && <span className="mt-1.5 inline-block whitespace-nowrap rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-black uppercase tracking-wider text-white sm:ml-2 sm:mt-0 sm:align-middle">{rebaja.porcentaje}% off{hastaDescuento(curso) ? ` hasta el ${hastaDescuento(curso)}` : ''}</span>}
      </p>
      <button type="button" onClick={irACompra} className="btn-acento group w-full sm:w-auto">
        <span className="con-brillo absolute inset-0" />{curso.modalidad === 'en_vivo' ? 'Reservar mi lugar' : 'Comprar el curso'} <ArrowDown className="h-4 w-4" />
      </button>
      {lugaresTexto(curso) && <p className="flex w-full items-center gap-1.5 text-sm font-black text-rose-300"><Users className="h-4 w-4" /> {lugaresTexto(curso)}</p>}
    </div>
  );
}

/** Preguntas frecuentes del curso en vivo, armadas solo con datos que ya están en el sistema. */
function Preguntas({ curso, conMuestra, alVerMuestra }: { curso: Detalle; conMuestra: boolean; alVerMuestra: () => void }) {
  const { capacidades } = useSesion();
  const encuentros = curso.modulos.filter((m) => m.clases.length).length;
  const lista: { p: string; r: ReactNode }[] = [
    ...(curso.fechas_texto ? [{ p: '¿Cuándo y a qué hora es?', r: `${curso.fechas_texto}, hora de Argentina. Son ${encuentros} ${encuentros === 1 ? 'encuentro' : 'encuentros'} en vivo por Zoom.` }] : []),
    { p: '¿Cómo entro a la clase?', r: 'Con el enlace de Zoom que te llega por mail. También queda guardado en el aula, dentro de tu cuenta.' },
    { p: '¿Qué pasa si no puedo asistir?', r: 'Cada encuentro queda grabado en el aula. Si faltás a uno, verlo entero te cuenta para el certificado, igual que haber estado en vivo.' },
    ...(descuento(curso) && hastaDescuento(curso) ? [{ p: '¿Hasta cuándo dura el descuento?', r: `El ${descuento(curso)!.porcentaje}% off vale hasta el ${hastaDescuento(curso)} inclusive (hora de Argentina). Desde el día siguiente el curso cuesta ${ars(descuento(curso)!.antes)}.` }] : []),
    { p: '¿Cómo puedo pagar?', r: <>Con Mercado Pago: tarjeta de crédito o débito, o dinero en cuenta (las cuotas las muestra Mercado Pago según tu tarjeta).{capacidades.transferencia ? ' También por transferencia: pagás al alias y mandás el comprobante por WhatsApp.' : ''}{curso.precio_usd_centavos > 0 && capacidades.stripe ? ' Desde el exterior, con tarjeta en dólares.' : ''}</> },
    { p: '¿Necesito saber de tecnología?', r: 'No. Es para abogados y abogadas que ya probaron algún chat de IA. No hace falta saber programar ni tener conocimientos técnicos.' },
    { p: '¿Qué certificado recibo?', r: `Un certificado emitido junto con la Fundación iRL1${curso.horas > 0 ? `, que acredita ${curso.horas} horas${horasTexto(curso) ? ` (${horasTexto(curso)})` : ''}` : ''}, con código, QR y registro en la blockchain de Bitcoin. Sale al asistir a los encuentros o ver sus grabaciones.` },
    ...(!curso.es_gratis ? [{ p: '¿Y si me arrepiento?', r: <>Tenés 10 días para arrepentirte, con devolución total y sin explicaciones (art. 34, Ley 24.240). <Link to="/arrepentimiento" className="enlace">Botón de arrepentimiento</Link>.</> }] : []),
    ...(conMuestra ? [{ p: '¿Puedo ver algo antes de inscribirme?', r: <>Sí: la presentación del curso es gratis. <button type="button" onClick={alVerMuestra} className="enlace">Mirarla ahora</button>.</> }] : []),
  ];
  return (
    <section aria-labelledby="preguntas-titulo">
      <h2 id="preguntas-titulo" className="text-2xl font-black md:text-3xl">Preguntas <span className="text-accent">frecuentes.</span></h2>
      <div className="mt-5 divide-y rounded-2xl border bg-card shadow-soft">
        {lista.map(({ p, r }) => (
          <details key={p} className="group px-5 py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold">
              {p}<ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <p className="mt-2 text-sm font-medium leading-relaxed text-foreground/70">{r}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/** «5 en vivo y 5 de lectura complementaria, que se suma en el aula», si las horas del certificado superan las del vivo. */
function horasTexto(c: Detalle): string | null {
  const vivo = Math.round(c.horas_vivo ?? 0);
  if (c.modalidad !== 'en_vivo' || !vivo || c.horas <= vivo) return null;
  return `${vivo} en vivo y ${c.horas - vivo} de lectura complementaria, que se suma en el aula`;
}

function irACompra() {
  document.getElementById('compra')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  // Sin cuenta, abre de una el formulario: ya tocó «Reservar», no hace falta otro toque.
  window.dispatchEvent(new Event('abrir-compra'));
}

/** Quien entra por cursos.marcorossi.com.ar/ig viene de votar en la historia «¿Te guardo un lugar?». */
function AvisoInstagram({ curso }: { curso: Detalle }) {
  if (curso.inscripto) {
    return (
      <div className="mb-6 flex animate-fade-in-up items-center gap-3 rounded-2xl bg-white p-4 text-navy-deep shadow-strong">
        <Check className="h-6 w-6 shrink-0 text-exito" strokeWidth={3} />
        <p className="text-sm font-bold leading-snug">Ya tenés tu lugar. El enlace de Zoom te llega por mail y queda en el aula.</p>
      </div>
    );
  }
  return (
    <div className="mb-6 animate-fade-in-up rounded-3xl bg-white p-5 text-navy-deep shadow-strong md:p-6">
      <p className="text-xs font-black uppercase tracking-[0.16em] text-accent">Desde Instagram</p>
      <p className="mt-2 text-xl font-black leading-tight md:text-2xl">Votaste que te guarde un lugar: acá está.</p>
      <p className="mt-2 text-sm font-medium leading-relaxed text-navy-deep/70">
        Lo confirmás en dos pasos: creás tu cuenta y elegís cómo pagar.
      </p>
      <button type="button" onClick={irACompra} className="btn-primario group mt-4 w-full sm:w-auto">
        <span className="con-brillo absolute inset-0" />Confirmar mi lugar <ArrowDown className="h-4 w-4" />
      </button>
    </div>
  );
}

/** En el celular, la compra queda abajo de todo: esta barra la tiene siempre a mano hasta que se ve. */
function BarraReserva({ curso }: { curso: Detalle }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const compra = document.getElementById('compra');
    if (!compra || !('IntersectionObserver' in window)) return;
    let compraALaVista = false;
    const actualizar = () => setVisible(!compraALaVista && window.scrollY > 280);
    const obs = new IntersectionObserver(([e]) => { compraALaVista = !!e?.isIntersecting; actualizar(); });
    obs.observe(compra);
    window.addEventListener('scroll', actualizar, { passive: true });
    actualizar();
    return () => { obs.disconnect(); window.removeEventListener('scroll', actualizar); };
  }, []);
  const vivo = curso.modalidad === 'en_vivo';
  return (
    <div className={cn('fixed inset-x-0 bottom-0 z-40 border-t border-foreground/10 bg-card/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-strong backdrop-blur transition-transform duration-300 lg:hidden', visible ? 'translate-y-0' : 'translate-y-full')} aria-hidden={!visible}>
      <div className="mx-auto flex max-w-xl items-center gap-3">
        <div className="min-w-0 flex-1 leading-tight">
          {curso.es_gratis
            ? <p className="text-lg font-black text-exito">Gratis</p>
            : <p className="text-lg font-black">{curso.precio_ars_centavos > 0 ? ars(curso.precio_ars_centavos) : usd(curso.precio_usd_centavos)}</p>}
          <p className="truncate text-xs font-semibold text-muted-foreground">{vivo && curso.fechas_texto ? curso.fechas_texto : cuotasTexto(curso) || 'Con certificado'}</p>
        </div>
        <button type="button" onClick={irACompra} tabIndex={visible ? 0 : -1} className="btn-primario group shrink-0">
          <span className="con-brillo absolute inset-0" />{vivo ? 'Reservar mi lugar' : curso.es_gratis ? 'Inscribirme' : 'Comprar'}
        </button>
      </div>
    </div>
  );
}

export default function CursoDetalle() {
  const { slug } = useParams();
  const { usuario } = useSesion();
  const { datos, error, cargando, recargar } = useDatos(() => api<{ curso: Detalle }>(`/cursos/${slug}`), [slug, usuario?.id]);
  const [muestra, setMuestra] = useState<ClaseTemario | null>(null);
  const [params, setParams] = useSearchParams();
  // Con ?muestra=1 (botón «Ver la presentación gratis» del inicio) se abre directo la clase de muestra.
  useEffect(() => {
    if (!datos || params.get('muestra') !== '1') return;
    const cl = datos.curso.modulos.flatMap((m) => m.clases).find((x) => x.vista_previa && x.video_id);
    if (cl) setMuestra(cl);
    setParams({}, { replace: true });
  }, [datos]); // eslint-disable-line react-hooks/exhaustive-deps

  if (cargando && !datos) return <Cargando />;
  if (error || !datos) return <div className="container py-12"><Aviso>{error || 'Ese curso no existe.'}</Aviso></div>;
  const c = datos.curso;
  const modulos = c.modulos.filter((m) => m.clases.length);

  const vivo = c.modalidad === 'en_vivo';
  // En vivo, cada renglón del temario es un tema del encuentro; la presentación de muestra no cuenta.
  const temas = c.modulos.flatMap((m) => m.clases).filter((cl) => !cl.vista_previa).length;
  const datosCurso = vivo
    ? [
        ...(c.fechas_texto ? [{ icono: CalendarDays, texto: c.fechas_texto }] : []),
        { icono: Video, texto: `${c.total_clases} ${c.total_clases === 1 ? 'clase' : 'clases'} en vivo por Zoom` },
        ...(temas ? [{ icono: PlayCircle, texto: `${temas} ${temas === 1 ? 'tema' : 'temas'} en el temario` }] : []),
        { icono: User, texto: c.docente },
        ...(lugaresTexto(c) ? [{ icono: Users, texto: lugaresTexto(c)! }] : []),
      ]
    : [
        { icono: User, texto: c.docente },
        { icono: BarChart3, texto: `Nivel ${c.nivel.toLowerCase()}` },
        { icono: PlayCircle, texto: `${c.total_clases} ${c.total_clases === 1 ? 'clase' : 'clases'}` },
        ...(c.minutos > 0 ? [{ icono: Clock, texto: `${duracion(c.minutos)} de video` }] : []),
      ];

  const resumen = [
    vivo ? `${c.total_clases} ${c.total_clases === 1 ? 'clase' : 'clases'} en vivo` : `${c.total_clases} ${c.total_clases === 1 ? 'clase' : 'clases'}`,
    ...(c.horas > 0 ? [`${c.horas} ${c.horas === 1 ? 'hora' : 'horas'}`] : []),
    `Nivel ${c.nivel.toLowerCase()}`,
  ];
  const conMarco = /marco rossi/i.test(c.docente);
  const proximamente = c.estado === 'proximamente';
  const rebaja = descuento(c);
  const primeraMuestra = modulos.flatMap((m) => m.clases).find((cl) => cl.vista_previa && cl.video_id);
  const desdeIg = canalDeLaVisita() === 'ig' && !proximamente;
  const conBarra = !proximamente && !c.inscripto && !c.cupo_completo;

  return (
    <>
      <section className="relative -mt-24 overflow-hidden bg-navy-deep pt-24 text-white">
        <FondoTecnico />
        <div className="container relative py-12 md:py-16 lg:pr-[27rem]">
          {desdeIg && <AvisoInstagram curso={c} />}
          <Link to="/" className="inline-flex animate-fade-in-up items-center gap-1.5 text-sm font-bold text-white/55 transition-colors hover:text-white"><ArrowLeft className="h-4 w-4" /> Todos los cursos</Link>
          <div className="mt-5 flex animate-fade-in-up flex-wrap gap-2 retardo-1">
            {vivo
              ? <span className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-xs font-black uppercase tracking-widest text-navy-deep"><PuntoVivo /> Curso en vivo</span>
              : <span className="pildora pildora-clara">{c.es_gratis ? 'Curso gratuito' : 'Curso'}</span>}
            {proximamente && <span className="insignia bg-white/15 text-white">Próximamente</span>}
            {c.estado === 'borrador' && <span className="insignia bg-amber-400 text-amber-950">Borrador: solo lo ve administración</span>}
          </div>
          <p className="mt-5 animate-fade-in-up text-xs font-black uppercase tracking-[0.18em] text-accent-claro retardo-1">{resumen.join(' · ')}</p>
          <h1 className="mt-3 animate-fade-in-up text-[clamp(2rem,4.6vw,3.4rem)] font-black leading-[1.08] retardo-1">{c.titulo}</h1>
          <p className="mt-5 max-w-2xl animate-fade-in-up text-base font-semibold leading-relaxed text-white/70 retardo-2 md:text-lg">{c.descripcion_corta}</p>
          {conBarra && <PrecioEnPortada curso={c} rebaja={rebaja} />}
          <ul className="mt-8 flex animate-fade-in-up flex-wrap gap-2.5 retardo-3">
            {datosCurso.map(({ icono: Icono, texto }) => (
              <li key={texto} className="cristal flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-white/90"><Icono className="h-4 w-4 text-accent-claro" /> {texto}</li>
            ))}
          </ul>
          <SelloCertificacion className="mt-5 animate-fade-in-up retardo-3" />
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
          {c.para_quien && (
            <Bloque titulo="Para quién es." resaltar="quién">
              <Texto className="text-base font-medium text-foreground/70">{c.para_quien}</Texto>
            </Bloque>
          )}
          {vivo && (
            <Bloque titulo="Cómo es." resaltar="Cómo">
              <ul className="grid gap-3 sm:grid-cols-2">
                {[
                  { icono: Video, texto: `${modulos.length} ${modulos.length === 1 ? 'encuentro' : 'encuentros'} en vivo por Zoom${c.fechas_texto ? `: ${c.fechas_texto} (hora de Argentina)` : ''}.` },
                  { icono: MessagesSquare, texto: 'Ejemplos reales mostrados en pantalla y tiempo para preguntas en cada encuentro.' },
                  { icono: PlayCircle, texto: 'Cada encuentro queda grabado en el aula: si no podés asistir, verlo entero te cuenta para el certificado.' },
                  { icono: Mail, texto: 'El enlace para entrar te llega por mail y queda guardado en el aula.' },
                  { icono: Award, texto: 'Certificado de la Fundación iRL1, con código y QR, registrado en la blockchain de Bitcoin.' },
                ].map(({ icono: Icono, texto }) => (
                  <li key={texto} className="flex gap-3 rounded-2xl border bg-card p-4 text-sm font-medium leading-snug text-foreground/75 shadow-soft">
                    <Icono className="mt-0.5 h-5 w-5 shrink-0 text-accent" /> {texto}
                  </li>
                ))}
              </ul>
            </Bloque>
          )}
          <section className="relative overflow-hidden rounded-4xl bg-navy-deep p-6 text-white shadow-strong md:p-10">
            <FondoTecnico />
            <div className="relative grid items-center gap-8 xl:grid-cols-[1fr_0.95fr]">
              <div>
                <TituloEscalonado texto="Tu certificado." resaltar={['certificado']} className="text-2xl font-black md:text-3xl" />
                <Aparecer retardo={100}>
                  <p className="mt-4 text-base font-medium leading-relaxed text-white/75">
                    Al terminar recibís un certificado emitido junto con la <strong className="text-white">Fundación iRL1</strong>{c.horas > 0 ? `, que acredita ${c.horas} ${c.horas === 1 ? 'hora' : 'horas'}${horasTexto(c) ? ` (${horasTexto(c)})` : ''}` : ''}.
                  </p>
                  <p className="mt-3 text-base font-medium leading-relaxed text-white/75">
                    Queda <strong className="text-white">registrado en la blockchain de Bitcoin</strong>: una constancia pública que nadie puede alterar, ni siquiera el estudio, y que cualquiera comprueba sin depender de nosotros.
                  </p>
                  <ul className="mt-5 space-y-2.5">
                    {['Código único y QR para verificarlo en línea', 'En PDF, listo para descargar o sumar a tu CV y LinkedIn', 'A la blockchain va solo una huella digital: ningún dato tuyo'].map((t) => (
                      <li key={t} className="flex items-start gap-2.5 text-sm font-semibold text-white/85"><Check className="mt-0.5 h-4 w-4 shrink-0 text-accent-claro" /> {t}</li>
                    ))}
                  </ul>
                  <div className="mt-6 flex flex-wrap items-center gap-4">
                    <img src="/aliados/irl1.png" alt="Fundación iRL1" width={577} height={274} loading="lazy" className="h-10 w-auto" />
                    <Link to="/verificar" className="text-sm font-bold text-white/70 underline underline-offset-4 hover:text-white">Cómo se verifica</Link>
                  </div>
                </Aparecer>
              </div>
              <Aparecer retardo={200}><CertificadoMuestra /></Aparecer>
            </div>
          </section>
          <section>
            <TituloEscalonado texto="Temario." resaltar={['Temario']} claro className="text-2xl font-black md:text-3xl" />
            <div className="mt-5 space-y-3">
              {modulos.map((m, i) => <Aparecer key={m.id} retardo={i * 80}><Modulo modulo={m} numero={i + 1} abiertoInicial={i === 0 || m.clases.some((cl) => cl.vista_previa && cl.video_id)} alVer={setMuestra} vivo={vivo} /></Aparecer>)}
            </div>
          </section>
          <Opiniones slug={c.slug} />
          {conMarco && <QuienLoDicta />}
          {vivo && !proximamente && <Preguntas curso={c} conMuestra={!!primeraMuestra} alVerMuestra={() => primeraMuestra && setMuestra(primeraMuestra)} />}
        </div>

        <aside className="lg:-mt-64">
          <div className="group sticky top-24 animate-fade-in-up overflow-hidden rounded-4xl border border-foreground/10 bg-card shadow-strong retardo-2">
            <Portada curso={c} />
            <div className="space-y-5 p-6">
              {proximamente ? (
                <div>
                  <p className="text-2xl font-black leading-tight">Próximamente</p>
                  <p className="mt-1.5 text-sm font-medium text-muted-foreground">Todavía no abrió la inscripción. Mientras tanto, mirá la presentación gratis.</p>
                </div>
              ) : (
              <div>
                {c.es_gratis ? (
                  <p className="text-4xl font-black text-exito">Gratis</p>
                ) : (
                  <div>
                    {rebaja && (
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-rose-600 px-3 py-1 text-xs font-black uppercase tracking-wider text-white shadow-md">{rebaja.porcentaje}% off{hastaDescuento(c) ? ` hasta el ${hastaDescuento(c)}` : ''}</span>
                        <s className="text-lg font-bold text-muted-foreground">{ars(rebaja.antes)}</s>
                      </div>
                    )}
                    {c.precio_ars_centavos > 0 && <p className="text-4xl font-black leading-none">{ars(c.precio_ars_centavos)} <span className="text-sm font-bold text-muted-foreground">pesos</span></p>}
                    {rebaja && <p className="mt-1.5 text-sm font-bold text-rose-600">Ahorrás {ars(rebaja.ahorro)}</p>}
                    {lugaresTexto(c) && !c.inscripto && <p className="mt-2 flex items-center gap-1.5 text-sm font-black text-rose-600"><Users className="h-4 w-4" /> {lugaresTexto(c)}</p>}
                    {cuotasTexto(c) && <p className="mt-2 inline-flex rounded-lg bg-exito/10 px-2.5 py-1 text-sm font-black text-exito">{cuotasTexto(c)}</p>}
                    {c.precio_usd_centavos > 0 && <p className={c.precio_ars_centavos ? 'mt-1.5 text-sm font-semibold text-muted-foreground' : 'text-4xl font-black leading-none'}>{c.precio_ars_centavos ? 'o ' : ''}{usd(c.precio_usd_centavos)} desde el exterior</p>}
                  </div>
                )}
              </div>
              )}
              <Link to="/verificar" className="flex items-center gap-3 rounded-2xl border border-foreground/10 bg-foreground/[0.03] p-3 transition-colors hover:bg-foreground/[0.06]">
                <img src="/aliados/irl1.png" alt="Fundación iRL1" className="h-8 w-auto shrink-0 brightness-0" />
                <span className="h-8 w-px shrink-0 bg-foreground/15" aria-hidden />
                <span className="leading-tight">
                  <span className="block text-sm font-black">Certificado de la Fundación iRL1</span>
                  <span className="mt-0.5 flex items-center gap-1 text-xs font-bold text-muted-foreground"><Bitcoin className="h-3.5 w-3.5 shrink-0 text-[#F7931A]" strokeWidth={2.6} /> Registrado en la blockchain de Bitcoin</span>
                </span>
              </Link>
              {primeraMuestra && !c.inscripto && (
                <button type="button" onClick={() => setMuestra(primeraMuestra)} className={cn(proximamente ? 'btn-primario btn-grande group' : 'btn-secundario', 'w-full')}>
                  {proximamente && <span className="con-brillo absolute inset-0" />}<Eye className="h-4 w-4" /> {proximamente ? 'Ver la presentación gratis' : 'Ver una clase gratis'}
                </button>
              )}
              {!proximamente && <div id="compra" className="scroll-mt-28"><Compra curso={c} alInscribir={recargar} /></div>}
              {!proximamente && !c.es_gratis && !c.inscripto && !c.cupo_completo && c.precio_ars_centavos > 0 && (
                <p className="text-center text-xs font-medium leading-relaxed text-muted-foreground">{cuotasTexto(c) ? `Pago con Mercado Pago: ${cuotasTexto(c)} con tarjeta de crédito, o en un pago con débito o dinero en cuenta.` : 'Pago único con Mercado Pago: tarjeta de crédito o débito, o dinero en cuenta. Las cuotas disponibles las muestra Mercado Pago según tu tarjeta.'}</p>
              )}
              <ul className="space-y-3 border-t pt-5 text-sm font-medium text-foreground/70">
                {vivo ? (
                  <>
                    <li className="flex gap-3"><Video className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> En vivo por Zoom{c.fechas_texto ? `: ${c.fechas_texto}` : ''}</li>
                    <li className="flex gap-3"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> El enlace para entrar te llega por mail y queda en el aula</li>
                    <li className="flex gap-3"><PlayCircle className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> Cada encuentro queda grabado en el aula</li>
                  </>
                ) : (
                  <li className="flex gap-3"><Infinito className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> Acceso a todas las clases, sin vencimiento</li>
                )}
                <li className="flex gap-3">
                  <Award className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  {c.requiere_examen
                    ? `Certificado de la Fundación iRL1, con QR y registro en Bitcoin, al completar las clases y aprobar el examen final (mínimo ${c.nota_minima}/100)`
                    : vivo ? 'Certificado de la Fundación iRL1, con QR y registro en Bitcoin, al asistir a los encuentros o ver sus grabaciones' : 'Certificado de la Fundación iRL1, con QR y registro en Bitcoin, al completar todas las clases'}
                </li>
                {c.horas > 0 && <li className="flex gap-3"><Clock className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> El certificado acredita {c.horas} {c.horas === 1 ? 'hora' : 'horas'}{horasTexto(c) ? `: ${horasTexto(c)}` : ''}</li>}
              </ul>
              {!proximamente && !c.es_gratis && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-emerald-950">
                  <p className="flex items-center gap-2 text-sm font-black"><ShieldCheck className="h-4 w-4 text-emerald-600" /> Comprás sin riesgo</p>
                  <ul className="mt-2 space-y-1.5 text-xs font-medium leading-snug">
                    <li className="flex gap-2"><RotateCcw className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" /><span>10 días para arrepentirte, con devolución total y sin explicaciones (art. 34, Ley 24.240). <Link to="/arrepentimiento" className="font-bold underline underline-offset-2">Botón de arrepentimiento</Link></span></li>
                    <li className="flex gap-2"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" /><span>El pago lo procesa Mercado Pago: no guardamos los datos de tu tarjeta.</span></li>
                    <li className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" /><span>Acceso al aula apenas se acredita el pago.</span></li>
                  </ul>
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      {conBarra && <><div className="h-20 lg:hidden" aria-hidden /><BarraReserva curso={c} /></>}

      <Ventana abierta={!!muestra} alCerrar={() => setMuestra(null)} titulo={muestra ? `Clase gratis: ${muestra.titulo}` : ''} ancha>
        {muestra?.video_id && (
          <>
            <VideoPropio key={muestra.id} videoId={muestra.video_id} claseId={muestra.id} titulo={muestra.titulo} subtitulos={muestra.subtitulos} liviano={false} marca="" muestra arrancar />
            {!c.inscripto && !proximamente && (
              <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm font-medium text-muted-foreground">{vivo ? `¿Te sirvió? Son ${modulos.length} encuentros en vivo por Zoom${c.fechas_texto ? ` (${c.fechas_texto})` : ''}, con certificado.` : `¿Te sirvió? El curso completo tiene ${c.total_clases} clases y certificado.`}</p>
                <button type="button" onClick={() => { setMuestra(null); irACompra(); }} className="btn-primario shrink-0">Quiero el curso</button>
              </div>
            )}
          </>
        )}
      </Ventana>
    </>
  );
}

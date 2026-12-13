// Páginas legales de la plataforma: términos, privacidad y botón de arrepentimiento
// (Ley 24.240 art. 34, Res. SCI 424/2020, Ley 25.326). Lenguaje claro, como pide la ley de defensa del consumidor.

import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Loader2, RotateCcw } from 'lucide-react';
import { api, mensajeDe } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { Aviso, Campo } from '@/components/ui';
import { FondoTecnico } from '@/components/efectos';

export const CUIT = '20-37191810-9';
export const DOMICILIO = '24 de Septiembre 717, piso 1, depto. D, San Miguel de Tucumán, Argentina';
export const CONTACTO = 'cursos@marcorossi.com.ar';
const ACTUALIZADO = '8 de diciembre de 2026';

function Pagina({ titulo, bajada, children }: { titulo: string; bajada?: string; children: ReactNode }) {
  return (
    <>
      <section className="relative -mt-24 overflow-hidden bg-navy-deep pt-24 text-white">
        <FondoTecnico />
        <div className="container relative py-12 md:py-14">
          <h1 className="animate-fade-in-up text-[clamp(2rem,4.4vw,3.2rem)] font-black leading-[1.08]">{titulo}</h1>
          {bajada && <p className="mt-4 max-w-2xl animate-fade-in-up text-base font-semibold leading-relaxed text-white/70 retardo-1">{bajada}</p>}
        </div>
      </section>
      <div className="container max-w-3xl py-12 md:py-16">{children}</div>
    </>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mt-9 first:mt-0">
      <h2 className="text-xl font-black">{titulo}</h2>
      <div className="mt-3 space-y-3 text-[15px] font-medium leading-relaxed text-foreground/75 [&_a]:enlace">{children}</div>
    </section>
  );
}

export function Terminos() {
  return (
    <Pagina titulo="Términos y condiciones" bajada={`Las reglas de uso de cursos.marcorossi.com.ar. Última actualización: ${ACTUALIZADO}.`}>
      <Seccion titulo="1. Quién ofrece los cursos">
        <p>Los cursos de esta plataforma los ofrece el Estudio Jurídico Marco Rossi, a cargo del abogado Marco Rossi, CUIT {CUIT}, con domicilio en {DOMICILIO}. Contacto: <a href={`mailto:${CONTACTO}`}>{CONTACTO}</a>.</p>
      </Seccion>
      <Seccion titulo="2. La cuenta">
        <p>Para inscribirte necesitás una cuenta personal, con tus datos reales. La cuenta es intransferible: no compartas tu acceso. Sos responsable de lo que se haga con ella.</p>
      </Seccion>
      <Seccion titulo="3. Precio y pago">
        <p>El precio de cada curso es el que se muestra en su página al momento de la compra, en pesos argentinos con impuestos incluidos, o en dólares para pagos desde el exterior. El pago se procesa por Mercado Pago o por el medio que se indique; la plataforma no guarda los datos de tu tarjeta.</p>
        <p>La inscripción queda confirmada cuando el medio de pago acredita el pago. En ese momento te llega un mail y el curso aparece en «Mis cursos».</p>
      </Seccion>
      <Seccion titulo="4. Cursos en vivo">
        <p>Los cursos en vivo se dictan por Zoom en las fechas publicadas. El enlace para entrar llega por mail a los inscriptos y queda en el aula. El cupo es limitado y se respeta el orden de pago.</p>
        <p>Si por fuerza mayor hay que cambiar una fecha, avisamos por mail con la nueva. Si la nueva fecha no te sirve, podés pedir la devolución total.</p>
      </Seccion>
      <Seccion titulo="5. Derecho de arrepentimiento">
        <p>Tenés 10 días corridos desde la compra para revocarla, sin costo y sin dar explicaciones (art. 34 de la Ley 24.240). Lo pedís desde el <Link to="/arrepentimiento">botón de arrepentimiento</Link>, sin necesidad de ingresar a tu cuenta. Te devolvemos el total por el mismo medio de pago.</p>
      </Seccion>
      <Seccion titulo="6. Contenido y propiedad intelectual">
        <p>Las clases, los videos, el material y las grabaciones son del estudio o de sus autores. Son para tu uso personal: no se pueden copiar, revender, publicar ni compartir con terceros. El material de los cursos es formativo y no constituye asesoramiento jurídico para un caso concreto.</p>
      </Seccion>
      <Seccion titulo="7. Certificados">
        <p>El certificado se emite cuando cumplís los requisitos del curso (asistencia o clases completas y, si corresponde, el examen). Lleva un código y un QR que cualquiera puede verificar en este sitio. Además, se registra en la blockchain de Bitcoin con OpenTimestamps: es una constancia pública de que el certificado existe con esos datos desde esa fecha, que se puede comprobar sin depender del estudio. Si el certificado se revoca, la verificación en este sitio lo indica.</p>
      </Seccion>
      <Seccion titulo="8. Tutor con inteligencia artificial">
        <p>Algunos cursos tienen un asistente que responde dudas con el contenido del curso. Puede equivocarse: verificá sus respuestas y no le cargues datos personales ni de clientes.</p>
      </Seccion>
      <Seccion titulo="9. Cambios y ley aplicable">
        <p>Podemos actualizar estos términos; los cambios no afectan las compras ya hechas. Se aplica la ley argentina. Como consumidor, podés reclamar también ante la autoridad de defensa del consumidor de tu jurisdicción o en <a href="https://www.argentina.gob.ar/produccion/defensadelconsumidor/formulario" target="_blank" rel="noopener noreferrer">Ventanilla Federal</a>.</p>
      </Seccion>
    </Pagina>
  );
}

export function Privacidad() {
  return (
    <Pagina titulo="Política de privacidad" bajada={`Qué datos usamos, para qué y cómo ejercer tus derechos. Última actualización: ${ACTUALIZADO}.`}>
      <Seccion titulo="Responsable">
        <p>El responsable de los datos es el Estudio Jurídico Marco Rossi (CUIT {CUIT}), con domicilio en {DOMICILIO} (<a href={`mailto:${CONTACTO}`}>{CONTACTO}</a>).</p>
      </Seccion>
      <Seccion titulo="Qué datos usamos">
        <p>Nombre, apellido, email y país de tu cuenta; si entrás con Google, el nombre y el email que Google nos comparte. Tu avance en los cursos, los exámenes y los certificados. De los pagos, solo el estado y el monto: los datos de la tarjeta quedan en Mercado Pago. Las preguntas que le hacés al tutor con IA.</p>
      </Seccion>
      <Seccion titulo="Para qué">
        <p>Para darte acceso a los cursos, emitir tus certificados, mandarte los avisos del curso (enlaces de Zoom, confirmaciones) y cumplir obligaciones legales y contables. No vendemos ni cedemos tus datos.</p>
      </Seccion>
      <Seccion titulo="Con quién se comparten">
        <p>Solo con los proveedores que hacen funcionar la plataforma: Mercado Pago (pagos), el servicio de envío de correos, Google (si entrás con Google) y el proveedor de inteligencia artificial del tutor, que recibe tu pregunta sin tu nombre ni tu email.</p>
        <p>Los certificados se pueden verificar públicamente con su código: la verificación muestra tu nombre, el curso y la fecha.</p>
        <p>Para registrar el certificado en Bitcoin, a los servicios públicos de OpenTimestamps y a la blockchain va solo una huella digital: un número que no permite reconstruir tu nombre ni ningún otro dato. Esa huella no se puede borrar de la blockchain, pero por sí sola no dice nada de vos.</p>
      </Seccion>
      <Seccion titulo="Tus derechos">
        <p>Podés pedir acceso, rectificación o supresión de tus datos escribiendo a <a href={`mailto:${CONTACTO}`}>{CONTACTO}</a> (Ley 25.326). La Agencia de Acceso a la Información Pública, órgano de control de la ley, atiende las denuncias y reclamos por incumplimiento de las normas de protección de datos personales.</p>
      </Seccion>
      <Seccion titulo="Cookies">
        <p>Usamos solo las cookies necesarias para mantener tu sesión abierta. No usamos cookies de publicidad.</p>
      </Seccion>
    </Pagina>
  );
}

export function Arrepentimiento() {
  const { usuario } = useSesion();
  const [f, setF] = useState({ nombre: usuario ? `${usuario.nombre} ${usuario.apellido ?? ''}`.trim() : '', email: usuario?.email ?? '', dni: '', curso: '', detalle: '' });
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [codigo, setCodigo] = useState('');
  const cambiar = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setError('');
    try {
      const r = await api<{ codigo: string }>('/arrepentimiento', { body: f });
      setCodigo(r.codigo);
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Pagina titulo="Botón de arrepentimiento" bajada="Tenés 10 días corridos desde la compra para revocarla, sin costo y sin explicaciones (art. 34, Ley 24.240). No hace falta ingresar a tu cuenta.">
      {codigo ? (
        <div className="rounded-3xl border border-emerald-200 bg-emerald-50 p-7 text-emerald-950">
          <CheckCircle2 className="h-8 w-8 text-emerald-600" />
          <h2 className="mt-3 text-xl font-black">Recibimos tu pedido</h2>
          <p className="mt-2 font-medium leading-relaxed">El código de tu pedido es <strong className="font-black tracking-wide">{codigo}</strong>. Te mandamos una constancia por mail. Te devolvemos el total por el mismo medio de pago y te avisamos cuando esté hecho.</p>
        </div>
      ) : (
        <form onSubmit={enviar} className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <Campo rotulo="Nombre y apellido"><input className="campo" required minLength={2} autoComplete="name" value={f.nombre} onChange={cambiar('nombre')} /></Campo>
            <Campo rotulo="Email de la compra"><input className="campo" type="email" required autoComplete="email" value={f.email} onChange={cambiar('email')} /></Campo>
            <Campo rotulo="DNI (opcional)"><input className="campo" inputMode="numeric" value={f.dni} onChange={cambiar('dni')} /></Campo>
            <Campo rotulo="Curso que compraste"><input className="campo" required minLength={2} value={f.curso} onChange={cambiar('curso')} /></Campo>
          </div>
          <Campo rotulo="Algo que quieras agregar (opcional)"><textarea className="campo min-h-24" maxLength={2000} value={f.detalle} onChange={cambiar('detalle')} /></Campo>
          {error && <Aviso>{error}</Aviso>}
          <button type="submit" disabled={ocupado} className="btn-primario btn-grande group">
            <span className="con-brillo absolute inset-0" />{ocupado ? <Loader2 className="h-5 w-5 animate-spin" /> : <RotateCcw className="h-5 w-5" />} Pedir la devolución
          </button>
          <p className="text-sm font-medium text-muted-foreground">Te llega por mail una constancia con el código del pedido. Más información en los <Link to="/terminos" className="enlace">términos y condiciones</Link>.</p>
        </form>
      )}
    </Pagina>
  );
}

// ---------------------------------------------------------------------------
// Bases del sorteo de becas (Marco, 13/12/2026). Se llega por cursos.marcorossi.com.ar/sorteo,
// que es el link corto del mensaje de ManyChat, y por un enlace discreto al pie del sitio.
// Lo que exige Meta para promociones (no patrocinada por Instagram ni Facebook, liberación) va en la sección 10.
// ---------------------------------------------------------------------------
const SORTEO = {
  instagram: '@marquitorossi',
  instagramUrl: 'https://www.instagram.com/marquitorossi',
  palabra: 'EMERGENCIA',
  cierre: 'martes 15 de diciembre de 2026 a las 12:00',
  sorteo: 'martes 15 de diciembre de 2026 a las 19:00',
  fechasCurso: '17 y 18 de diciembre de 2026, de 15:00 a 17:30',
  curso: 'Curso práctico de IA para abogados: del chat al agente legal',
  cursoUrl: '/cursos/ia-para-abogados-en-vivo',
};

export function Sorteo() {
  return (
    <Pagina titulo="Bases del sorteo de becas" bajada={`10 becas para el ${SORTEO.curso}. Horarios en hora de Argentina.`}>
      <Seccion titulo="1. Quién organiza">
        <p>El sorteo lo organiza el Estudio Jurídico Marco Rossi, a cargo del abogado Marco Rossi, CUIT {CUIT}, con domicilio en {DOMICILIO}. Contacto: <a href={`mailto:${CONTACTO}`}>{CONTACTO}</a>.</p>
      </Seccion>
      <Seccion titulo="2. Qué se sortea">
        <p>10 becas para la edición en vivo del <Link to={SORTEO.cursoUrl}>{SORTEO.curso}</Link>, que se dicta por Zoom el {SORTEO.fechasCurso}:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li><strong>5 becas completas:</strong> el curso sin costo.</li>
          <li><strong>5 becas al 50 %:</strong> el curso a mitad del precio vigente el día del sorteo.</li>
        </ul>
        <p>Cada beca incluye lo mismo que la inscripción paga: los dos encuentros, sus grabaciones en el aula y el certificado. Es personal, no se transfiere, no se cambia por dinero ni por otro curso y vale solo para esta edición.</p>
      </Seccion>
      <Seccion titulo="3. Quién puede participar">
        <p>Personas mayores de 18 años, de cualquier país, con una cuenta personal y real de Instagram o de Facebook. No participan quienes trabajan o colaboran con el estudio.</p>
      </Seccion>
      <Seccion titulo="4. Cómo se participa">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Seguir a <a href={SORTEO.instagramUrl} target="_blank" rel="noopener noreferrer">{SORTEO.instagram}</a> en Instagram, o la página de Marco Rossi en Facebook si participás desde ahí.</li>
          <li>Comentar la palabra <strong>{SORTEO.palabra}</strong> en la publicación del sorteo, en Instagram o en Facebook.</li>
        </ul>
        <p>No hay que comprar ni pagar nada para participar. Etiquetar a otras personas no es un requisito y no suma chances. Cada cuenta participa una sola vez, aunque comente varias veces.</p>
      </Seccion>
      <Seccion titulo="5. Plazo">
        <p>Se puede participar desde que se publica el sorteo hasta el {SORTEO.cierre}. Los comentarios posteriores no participan.</p>
      </Seccion>
      <Seccion titulo="6. Cómo se sortea">
        <p>El {SORTEO.sorteo}, en vivo por Instagram. Se sortea entre todos los comentarios válidos de las dos publicaciones con una herramienta de sorteo al azar que emite un certificado con enlace público.</p>
        <p>Primero salen las 5 becas completas, después las 5 becas al 50 % y después 5 suplentes, en ese orden. Si sale una cuenta que no cumple los requisitos, se pasa a la siguiente. Si una misma persona sale dos veces (por ejemplo, desde Instagram y desde Facebook), se queda con el mejor premio y el otro pasa al primer suplente.</p>
      </Seccion>
      <Seccion titulo="7. Ganadores">
        <p>Se publican el mismo martes en las historias de {SORTEO.instagram} y en un comentario fijado de la publicación, junto con el enlace al certificado del sorteo.</p>
        <p>Le escribimos a cada ganador por mensaje directo. Tiene 24 horas para responder; si no responde, la beca pasa al primer suplente. Para usar la beca hay que tener una cuenta en cursos.marcorossi.com.ar, y el estudio hace la inscripción. En la beca al 50 %, la otra mitad se paga antes del inicio del curso, solo dentro de cursos.marcorossi.com.ar.</p>
      </Seccion>
      <Seccion titulo="8. Cuidado con las cuentas falsas">
        <p>Solo escribimos desde {SORTEO.instagram} y desde la página de Marco Rossi en Facebook. Nunca pedimos pagos, datos de tarjeta, contraseñas ni códigos para entregar una beca. Si te escribe otra cuenta, es falsa: no le respondas y denunciala.</p>
      </Seccion>
      <Seccion titulo="9. Datos personales">
        <p>Usamos el nombre de usuario de quien participa solo para hacer el sorteo y avisar a los ganadores. Los nombres de usuario de los ganadores y suplentes se publican. Más información en la <Link to="/privacidad">política de privacidad</Link>.</p>
      </Seccion>
      <Seccion titulo="10. Instagram y Facebook">
        <p>Esta promoción no está patrocinada, avalada ni administrada por Instagram, Facebook ni Meta, ni está asociada a ellas. Quien participa libera a Meta de toda responsabilidad. Los datos los recibe el estudio, no Meta.</p>
      </Seccion>
      <Seccion titulo="11. Cambios y aceptación">
        <p>Si por un problema técnico o de fuerza mayor hay que cambiar la fecha o la hora del sorteo, lo avisamos en {SORTEO.instagram} y en esta página. Participar implica aceptar estas bases.</p>
      </Seccion>
    </Pagina>
  );
}

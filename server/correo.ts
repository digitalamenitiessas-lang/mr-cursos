// Envío de correos por Resend. Sin clave (desarrollo), el correo sale por la consola del servidor.

import { config, PRODUCCION } from './config';
import { q, q1 } from './db';
import { diaLargo, hastaNivelacion } from './nivelacion';

interface Correo { para: string; asunto: string; html: string; enlace?: string }

/** Solo desarrollo: últimos correos, para que las pruebas automáticas puedan leer los enlaces. */
export const correosDev: Array<Correo & { fecha: string }> = [];

const escapar = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function plantilla(titulo: string, texto: string, boton?: { etiqueta: string; enlace: string }, pie = ''): string {
  return `<!doctype html><html><body style="margin:0;background:#f3f7fa;font-family:Arial,Helvetica,sans-serif;color:#01101E">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#01101E;color:#ffffff;padding:20px 28px;font-size:15px;letter-spacing:.04em">MARCO ROSSI · CURSOS</td></tr>
<tr><td style="padding:28px">
<h1 style="font-size:20px;margin:0 0 12px">${escapar(titulo)}</h1>
<p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#313852">${texto}</p>
${boton ? `<a href="${boton.enlace}" style="display:inline-block;background:#01101E;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-size:15px">${escapar(boton.etiqueta)}</a>
<p style="font-size:12px;color:#577C8E;margin:20px 0 0;word-break:break-all">Si el botón no funciona, copiá este enlace: ${boton.enlace}</p>` : ''}
</td></tr></table>
<p style="font-size:12px;color:#577C8E;margin:16px 0 0">Estudio Jurídico Marco Rossi · Tucumán, Argentina</p>${pie}
</td></tr></table></body></html>`;
}

async function enviar(correo: Correo): Promise<void> {
  if (!config.resendKey) {
    if (PRODUCCION) {
      console.error(`[correo] falta RESEND_API_KEY: no se envió «${correo.asunto}»`);
      return;
    }
    correosDev.unshift({ ...correo, fecha: new Date().toISOString() });
    correosDev.length = Math.min(correosDev.length, 20);
    console.log(`\n[correo de prueba] Para: ${correo.para}\n  Asunto: ${correo.asunto}${correo.enlace ? `\n  Enlace: ${correo.enlace}` : ''}\n`);
    return;
  }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.remitente, to: [correo.para], subject: correo.asunto, html: correo.html }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) console.error(`[correo] Resend respondió ${r.status}: ${(await r.text()).slice(0, 300)}`);
    else q(`insert into consumo (servicio, unidades) values ('resend', 1)`).catch(() => {});
  } catch (e) {
    // Un correo que falla no tiene que romper el registro ni el pago.
    console.error('[correo] no se pudo enviar:', (e as Error).message);
  }
}

export function correoVerificacion(para: string, nombre: string, token: string) {
  const enlace = `${config.appUrl}/verificar-email?token=${token}`;
  return enviar({
    para,
    enlace,
    asunto: 'Confirmá tu email',
    html: plantilla(`Hola, ${nombre}`, 'Confirmá tu dirección de email para recibir los avisos de tus cursos y poder recuperar la cuenta si olvidás la contraseña. El enlace vale por 48 horas.', { etiqueta: 'Confirmar mi email', enlace }),
  });
}

export function correoRecuperacion(para: string, nombre: string, token: string) {
  const enlace = `${config.appUrl}/restablecer?token=${token}`;
  return enviar({
    para,
    enlace,
    asunto: 'Restablecer tu contraseña',
    html: plantilla(`Hola, ${nombre}`, 'Recibimos un pedido para cambiar tu contraseña. El enlace vale por una hora. Si no fuiste vos, ignorá este correo: tu contraseña sigue igual.', { etiqueta: 'Elegir una contraseña nueva', enlace }),
  });
}

/** Texto de un curso en vivo: fechas y, si ya está cargado, el enlace de Zoom. */
function textoEnVivo(fechas: string, enlaceVivo: string | null): string {
  const cuando = fechas ? ` Es en vivo por Zoom: <strong>${escapar(fechas)}</strong>.` : ' Es en vivo por Zoom.';
  const zoom = enlaceVivo
    ? ` Enlace para entrar: <a href="${escapar(enlaceVivo)}">${escapar(enlaceVivo)}</a>. También lo tenés siempre en el aula.`
    : ' El enlace para entrar te lo mandamos por mail antes del encuentro y lo vas a ver en el aula.';
  return cuando + zoom;
}

export async function correoInscripcion(para: string, nombre: string, tituloCurso: string, slug: string) {
  const enlace = `${config.appUrl}/aprender/${slug}`;
  const curso = await q1(
    `select id, modalidad, fechas_texto, (select count(*)::int from nivelacion_preguntas p where p.curso_id = cursos.id and p.activa) as preguntas
       from cursos where slug = $1`,
    [slug],
  ).catch(() => null);
  if (curso?.modalidad !== 'en_vivo') {
    return enviar({
      para,
      enlace,
      asunto: `Ya tenés acceso a «${tituloCurso}»`,
      html: plantilla(`Hola, ${nombre}`, `Tu inscripción a <strong>${escapar(tituloCurso)}</strong> está activa. Podés empezar cuando quieras.`, { etiqueta: 'Ir al curso', enlace }),
    });
  }
  // En vivo: confirmación, el Zoom llega antes de la clase y, si hay test, la invitación a hacerlo.
  const cuando = curso.fechas_texto ? ` Es en vivo por Zoom: <strong>${escapar(curso.fechas_texto)}</strong>.` : ' Es en vivo por Zoom.';
  const zoom = ' Antes de la clase te mandamos por mail el enlace de Zoom. También vas a poder entrar desde el aula.';
  let test = '';
  if (curso.preguntas > 0) {
    const hasta = await hastaNivelacion(curso.id).catch(() => null);
    test = `<br><br>Mientras tanto, te pedimos que completes el <strong>test de nivelación</strong>${hasta ? ` hasta ${diaLargo(hasta)}` : ''}: `
      + `son ${curso.preguntas} preguntas cortas sobre a qué te dedicás y cómo usás hoy la inteligencia artificial. Lleva unos 3 minutos `
      + 'y con tus respuestas preparamos la clase para el grupo.';
  }
  const boton = curso.preguntas > 0
    ? { etiqueta: 'Hacer el test de nivelación', enlace: `${enlace}/nivelacion` }
    : { etiqueta: 'Ir al aula', enlace };
  return enviar({
    para,
    enlace: boton.enlace,
    asunto: `Inscripción confirmada: «${tituloCurso}»`,
    html: plantilla(`Hola, ${nombre}`, `Tu inscripción a <strong>${escapar(tituloCurso)}</strong> está confirmada.${cuando}${zoom}${test}`, boton),
  });
}

/** Recordatorio diario a quien todavía no hizo el test de nivelación de un curso en vivo. */
export function correoRecordatorioNivelacion(para: string, nombre: string, tituloCurso: string, slug: string, hasta: string, hoy: string, preguntas: number) {
  const enlace = `${config.appUrl}/aprender/${slug}/nivelacion`;
  const ultimo = hasta === hoy;
  return enviar({
    para,
    enlace,
    asunto: ultimo ? `Hoy es el último día para el test de «${tituloCurso}»` : `Te falta el test de nivelación de «${tituloCurso}»`,
    html: plantilla(
      `Hola, ${nombre}`,
      `Todavía no completaste el <strong>test de nivelación</strong> de <strong>${escapar(tituloCurso)}</strong>. `
        + (ultimo ? '<strong>Hoy es el último día</strong> para responderlo. ' : `Tenés tiempo hasta ${diaLargo(hasta)}. `)
        + `Son ${preguntas} preguntas cortas sobre a qué te dedicás y cómo usás hoy la inteligencia artificial: lleva unos 3 minutos `
        + 'y con tus respuestas preparamos la clase para el grupo.'
        + `<br><br><span style="font-size:12px;color:#6b7280">Si no querés recibir estos recordatorios, desactivalos en <a href="${config.appUrl}/cuenta">Tu cuenta</a>.</span>`,
      { etiqueta: 'Hacer el test de nivelación', enlace },
    ),
  });
}

/** Pesos con separador argentino: «$ 80.000». */
const pesos = (centavos: number) => `$ ${(centavos / 100).toLocaleString('es-AR', { maximumFractionDigits: 2 })}`;

/** Enlace de WhatsApp para mandar el comprobante de una transferencia, con el mensaje ya escrito. */
export function enlaceComprobante(tituloCurso: string, montoCentavos: number, email: string): string {
  const texto = `Hola, te mando el comprobante de la transferencia de ${pesos(montoCentavos)} para inscribirme en «${tituloCurso}». El email de mi cuenta es ${email}.`;
  return `https://wa.me/${config.transferencia.whatsapp}?text=${encodeURIComponent(texto)}`;
}

/** Número para mostrar: «381 300-7791». */
export function whatsappVisible(): string {
  const n = config.transferencia.whatsapp.replace(/^549/, '');
  return n.length === 10 ? `${n.slice(0, 3)} ${n.slice(3, 6)}-${n.slice(6)}` : n;
}

/** Recordatorio diario a quien empezó a pagar un curso en vivo y no terminó: el pago por transferencia como opción. */
export function correoRecordatorioPago(para: string, nombre: string, tituloCurso: string, slug: string, montoCentavos: number, fechas: string | null) {
  const t = config.transferencia;
  const enlace = enlaceComprobante(tituloCurso, montoCentavos, para);
  const curso = `${config.appUrl}/cursos/${slug}`;
  return enviar({
    para,
    enlace,
    asunto: `Tu lugar en «${tituloCurso}» todavía no está confirmado`,
    html: plantilla(
      `Hola, ${nombre}`,
      `Empezaste la inscripción a <strong>${escapar(tituloCurso)}</strong>${fechas ? ` (${escapar(fechas)})` : ''}, pero el pago no se completó y tu lugar todavía no está reservado.`
        + `<br><br>Si te resulta más cómodo, podés pagar <strong>${pesos(montoCentavos)}</strong> por transferencia:`
        + `<br>Alias: <strong>${escapar(t.alias)}</strong><br>CVU: <strong>${escapar(t.cvu)}</strong>`
        + `<br><br>Después mandá el comprobante por WhatsApp al <strong>${whatsappVisible()}</strong> para completar tu inscripción. `
        + `También podés pagar con Mercado Pago desde <a href="${curso}">la página del curso</a>.`
        + `<br><br><span style="font-size:12px;color:#6b7280">Si no querés recibir estos recordatorios, desactivalos en <a href="${config.appUrl}/cuenta">Tu cuenta</a>.</span>`,
      { etiqueta: 'Mandar el comprobante por WhatsApp', enlace },
    ),
  });
}

/** Aviso a los inscriptos de un curso en vivo con las fechas y el enlace de Zoom. */
export function correoEnlaceVivo(para: string, nombre: string, tituloCurso: string, slug: string, fechas: string, enlaceVivo: string) {
  const enlace = `${config.appUrl}/aprender/${slug}`;
  return enviar({
    para,
    enlace,
    asunto: `Enlace de Zoom: «${tituloCurso}»`,
    html: plantilla(`Hola, ${nombre}`, `Te esperamos en <strong>${escapar(tituloCurso)}</strong>.${textoEnVivo(fechas, enlaceVivo)}`, { etiqueta: 'Ir al aula', enlace }),
  });
}

export function correoCertificado(para: string, nombre: string, tituloCurso: string, codigo: string, slug: string) {
  const enlace = `${config.appUrl}/verificar/${codigo}`;
  return enviar({
    para,
    enlace,
    asunto: `Tu certificado de «${tituloCurso}»`,
    html: plantilla(`Felicitaciones, ${nombre}`, `Completaste <strong>${escapar(tituloCurso)}</strong>. Tu certificado ya está disponible en la plataforma y cualquiera puede comprobar su validez con el código <strong>${codigo}</strong> o el QR.`
      + (config.selloBitcoin ? '<br><br>Además, en las próximas horas queda registrado en la blockchain de Bitcoin: una constancia pública, que nadie puede borrar ni alterar, de que tu certificado existe con estos datos desde hoy.' : '')
      + `<br><br>¿Nos contás qué te pareció el curso? Son cinco estrellas y, si querés, dos líneas: <a href="${config.appUrl}/aprender/${encodeURIComponent(slug)}#opinar">dejar mi opinión</a>.`,
      { etiqueta: 'Ver mi certificado', enlace }),
  });
}

/** Constancia del pedido de arrepentimiento, con su código (Res. SCI 424/2020). */
export function correoArrepentimiento(para: string, nombre: string, codigo: string, curso: string) {
  return enviar({
    para,
    asunto: `Recibimos tu pedido de arrepentimiento · ${codigo}`,
    html: plantilla(`Hola, ${nombre}`,
      `Recibimos tu pedido de revocar la compra de «${escapar(curso)}». El código de tu pedido es <strong>${escapar(codigo)}</strong>. ` +
      'Si lo hiciste dentro de los 10 días corridos desde la compra, te devolvemos el total por el mismo medio de pago, sin costo ni explicaciones. ' +
      'Te escribimos cuando el reintegro esté hecho.'),
  });
}

/** Aviso a administración de un pedido de arrepentimiento. */
export function correoArrepentimientoAdmin(para: string, d: { codigo: string; nombre: string; email: string; dni?: string | null; curso: string; detalle?: string | null }) {
  return enviar({
    para,
    asunto: `Pedido de arrepentimiento ${d.codigo}`,
    html: plantilla('Pedido de arrepentimiento',
      `Código: ${escapar(d.codigo)}<br>Nombre: ${escapar(d.nombre)}<br>Email: ${escapar(d.email)}<br>DNI: ${escapar(d.dni || '—')}<br>` +
      `Curso: ${escapar(d.curso)}<br>Detalle: ${escapar(d.detalle || '—')}<br><br>Hay que reintegrar el pago desde Mercado Pago si está dentro de los 10 días.`),
  });
}

/** Aviso del curso a cada inscripto (lo escribe el administrador en el panel). */
export function correoAvisoCurso(para: string, nombre: string, tituloCurso: string, slug: string, titulo: string, texto: string) {
  const enlace = `${config.appUrl}/aprender/${slug}`;
  return enviar({
    para,
    enlace,
    asunto: `${titulo} · ${tituloCurso}`,
    html: plantilla(titulo, `Hola, ${escapar(nombre)}.<br><br>${escapar(texto).replace(/\n/g, '<br>')}`, { etiqueta: 'Ir al aula', enlace }),
  });
}

/** Al alumno que dejó de entrar a un curso que no terminó: dónde quedó y un enlace para seguir. */
export function correoReenganche(para: string, nombre: string, tituloCurso: string, slug: string, seguir: { clase_id: string; titulo: string } | null, faltan: number) {
  const enlace = seguir ? `${config.appUrl}/aprender/${slug}/clase/${seguir.clase_id}` : `${config.appUrl}/aprender/${slug}`;
  return enviar({
    para,
    enlace,
    asunto: `Seguí donde dejaste: ${tituloCurso}`,
    html: plantilla(
      `Hola, ${nombre}`,
      `Hace unos días que no entrás a <strong>${escapar(tituloCurso)}</strong>.`
        + (seguir ? ` Quedaste en la clase <strong>${escapar(seguir.titulo)}</strong>.` : '')
        + ` Te ${faltan === 1 ? 'falta 1 clase' : `faltan ${faltan} clases`} para terminarlo y obtener el certificado.`
        + `<br><br><span style="font-size:12px;color:#6b7280">Si no querés recibir estos recordatorios, desactivalos en <a href="${config.appUrl}/cuenta">Tu cuenta</a>.</span>`,
      { etiqueta: 'Seguir donde dejé', enlace },
    ),
  });
}

/** Al terminar el curso: pide la opinión (se deja en el aula y sale en la página del curso). */
export function correoPedirOpinion(para: string, nombre: string, tituloCurso: string, slug: string) {
  const enlace = `${config.appUrl}/aprender/${slug}#opinar`;
  return enviar({
    para,
    enlace,
    asunto: `¿Qué te pareció «${tituloCurso}»?`,
    html: plantilla(
      `Hola, ${nombre}`,
      `Gracias por hacer <strong>${escapar(tituloCurso)}</strong>. ¿Nos contás qué te pareció? Son cinco estrellas y, si querés, dos líneas.`
        + ' Tu opinión nos ayuda a mejorar el curso y a que otros colegas se animen.'
        + `<br><br><span style="font-size:12px;color:#6b7280">Si no querés recibir estos avisos, desactivalos en <a href="${config.appUrl}/cuenta">Tu cuenta</a>.</span>`,
      { etiqueta: 'Dejar mi opinión', enlace },
    ),
  });
}

/** Al alumno, cuando le responden la pregunta que dejó en una clase. */
export function correoRespuestaPregunta(para: string, nombre: string, tituloCurso: string, slug: string, claseId: string, tituloClase: string) {
  const enlace = `${config.appUrl}/aprender/${slug}/clase/${claseId}`;
  return enviar({
    para,
    enlace,
    asunto: `Respondieron tu pregunta en «${tituloClase}»`,
    html: plantilla(`Hola, ${nombre}`, `Ya está la respuesta a la pregunta que dejaste en la clase <strong>${escapar(tituloClase)}</strong> de <strong>${escapar(tituloCurso)}</strong>.`, { etiqueta: 'Ver la respuesta', enlace }),
  });
}

/** A los administradores, cuando un alumno deja una pregunta. */
export function correoPreguntaAdmin(para: string, alumno: string, tituloCurso: string, tituloClase: string, texto: string) {
  const enlace = `${config.appUrl}/admin?tab=preguntas`;
  return enviar({
    para,
    enlace,
    asunto: `Pregunta nueva en «${tituloClase}»`,
    html: plantilla('Pregunta nueva', `<strong>${escapar(alumno)}</strong> preguntó en <strong>${escapar(tituloClase)}</strong> (${escapar(tituloCurso)}):<br><br><em>${escapar(texto.slice(0, 1500)).replace(/\n/g, '<br>')}</em>`, { etiqueta: 'Responder', enlace }),
  });
}

/** Avisos de costos y topes de los servicios (a los administradores). */
export function correoCostos(para: string, titulo: string, lineas: string[]) {
  const enlace = `${config.appUrl}/admin?tab=costos`;
  return enviar({
    para,
    enlace,
    asunto: titulo,
    html: plantilla(titulo, lineas.map(escapar).join('<br>'), { etiqueta: 'Ver costos en el panel', enlace }),
  });
}

/** Mailing del panel: un texto libre a un público elegido. Lo promocional lleva el enlace para darse de baja. */
export function correoMailing(para: string, nombre: string, asunto: string, texto: string, boton: { etiqueta: string; enlace: string } | null, tokenBaja: string | null) {
  const pie = tokenBaja
    ? `<p style="font-size:12px;color:#577C8E;margin:8px 0 0">¿No querés recibir más novedades? <a href="${config.appUrl}/novedades/baja/${tokenBaja}" style="color:#577C8E">Darte de baja</a>.</p>`
    : '';
  return enviar({
    para,
    enlace: boton?.enlace,
    asunto,
    html: plantilla(asunto, `Hola, ${escapar(nombre)}.<br><br>${escapar(texto).replace(/\n/g, '<br>')}`, boton ?? undefined, pie),
  });
}

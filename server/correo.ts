// Envío de correos por Resend. Sin clave (desarrollo), el correo sale por la consola del servidor.

import { config, PRODUCCION } from './config';

interface Correo { para: string; asunto: string; html: string; enlace?: string }

/** Solo desarrollo: últimos correos, para que las pruebas automáticas puedan leer los enlaces. */
export const correosDev: Array<Correo & { fecha: string }> = [];

const escapar = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function plantilla(titulo: string, texto: string, boton?: { etiqueta: string; enlace: string }): string {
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
<p style="font-size:12px;color:#577C8E;margin:16px 0 0">Estudio Jurídico Marco Rossi · Tucumán, Argentina</p>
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
    html: plantilla(`Hola, ${nombre}`, 'Para activar tu cuenta e inscribirte a los cursos, confirmá tu dirección de email. El enlace vale por 48 horas.', { etiqueta: 'Confirmar mi email', enlace }),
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

export function correoInscripcion(para: string, nombre: string, tituloCurso: string, slug: string) {
  const enlace = `${config.appUrl}/aprender/${slug}`;
  return enviar({
    para,
    enlace,
    asunto: `Ya tenés acceso a «${tituloCurso}»`,
    html: plantilla(`Hola, ${nombre}`, `Tu inscripción a <strong>${escapar(tituloCurso)}</strong> está activa. Podés empezar cuando quieras.`, { etiqueta: 'Ir al curso', enlace }),
  });
}

export function correoCertificado(para: string, nombre: string, tituloCurso: string, codigo: string) {
  const enlace = `${config.appUrl}/verificar/${codigo}`;
  return enviar({
    para,
    enlace,
    asunto: `Tu certificado de «${tituloCurso}»`,
    html: plantilla(`Felicitaciones, ${nombre}`, `Completaste <strong>${escapar(tituloCurso)}</strong>. Tu certificado ya está disponible en la plataforma y cualquiera puede comprobar su validez con el código <strong>${codigo}</strong> o el QR.`, { etiqueta: 'Ver mi certificado', enlace }),
  });
}

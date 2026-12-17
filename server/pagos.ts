// Pagos: Stripe (USD, alumnos del exterior) y Mercado Pago (ARS, Argentina).
//
// Un pago se acredita por dos caminos que llegan al mismo lugar y no se pisan:
//   1. el webhook del proveedor (el confiable: llega aunque el alumno cierre la pestaña);
//   2. la vuelta del alumno al sitio (/pago/resultado), que consulta al proveedor en el momento.
// En los dos casos el dato se le pregunta al proveedor con nuestra clave: nunca se le cree
// al navegador. Se comparan monto y moneda contra lo que guardamos al iniciar el pago.

import { createHmac, timingSafeEqual } from 'node:crypto';
import Stripe from 'stripe';
import { z } from 'zod';
import { ruta, ErrorHttp, responderJson, type Ctx, type CtxUsuario } from './http';
import { q, q1, transaccion } from './db';
import { config } from './config';
import { correoInscripcion } from './correo';
import { controlarCupo } from './cursos';
import { PRECIO_ARS, DESCUENTO_HASTA } from './precios';
import { whatsapp } from './auth';

let stripeCliente: Stripe | null = null;
function stripe(): Stripe {
  if (!config.stripeKey) throw new ErrorHttp(503, 'El pago con tarjeta internacional no está disponible.');
  return (stripeCliente ??= new Stripe(config.stripeKey));
}

// ---------------------------------------------------------------------------
// Acreditar y revertir
// ---------------------------------------------------------------------------

async function acreditar(pagoId: string, pagoExternoId: string | null, detalle: unknown): Promise<void> {
  const acreditado = await transaccion(async (cl) => {
    const p = (
      await cl.query(
        `update pagos set estado = 'aprobado', aprobado_at = now(), pago_externo_id = $2, detalle = $3
          where id = $1 and estado in ('pendiente', 'rechazado') returning usuario_id, curso_id, proveedor`,
        [pagoId, pagoExternoId, JSON.stringify(detalle ?? null)],
      )
    ).rows[0];
    if (!p) return null; // ya estaba acreditado (webhook y vuelta del alumno casi juntos)
    await cl.query(
      `insert into inscripciones (usuario_id, curso_id, origen) values ($1, $2, $3)
       on conflict (usuario_id, curso_id) do update set estado = 'activa', origen = excluded.origen`,
      [p.usuario_id, p.curso_id, p.proveedor],
    );
    return p;
  });
  if (!acreditado) return;
  const d = await q1(
    `select u.email, u.nombre, c.titulo, c.slug from usuarios u, cursos c where u.id = $1 and c.id = $2`,
    [acreditado.usuario_id, acreditado.curso_id],
  );
  console.log(`[pagos] acreditado ${pagoId} (${acreditado.proveedor}) → ${d.email} / ${d.slug}`);
  correoInscripcion(d.email, d.nombre, d.titulo, d.slug).catch(() => {});
}

async function rechazar(pagoId: string, detalle: unknown) {
  await q(`update pagos set estado = 'rechazado', detalle = $2 where id = $1 and estado = 'pendiente'`, [pagoId, JSON.stringify(detalle ?? null)]);
}

/** Devolución o contracargo: el pago queda reembolsado y el alumno pierde el acceso. */
async function reembolsar(pagoId: string) {
  await transaccion(async (cl) => {
    const p = (
      await cl.query(`update pagos set estado = 'reembolsado' where id = $1 and estado = 'aprobado' returning usuario_id, curso_id`, [pagoId])
    ).rows[0];
    if (!p) return;
    await cl.query(`update inscripciones set estado = 'revocada' where usuario_id = $1 and curso_id = $2`, [p.usuario_id, p.curso_id]);
    console.log(`[pagos] reembolsado ${pagoId}: acceso dado de baja`);
  });
}

// ---------------------------------------------------------------------------
// Consultas a los proveedores
// ---------------------------------------------------------------------------

async function verificarStripe(sessionId: string): Promise<string | null> {
  const sesion = await stripe().checkout.sessions.retrieve(sessionId);
  const pagoId = sesion.metadata?.pago_id;
  if (!pagoId) return null;
  const pago = await q1('select * from pagos where id = $1 and proveedor = $2', [pagoId, 'stripe']);
  if (!pago || pago.ref_externa !== sesion.id) return null;
  if (sesion.payment_status === 'paid') {
    if (sesion.amount_total !== pago.monto_centavos || (sesion.currency || '').toUpperCase() !== pago.moneda) {
      console.error(`[pagos] Stripe ${sesion.id}: monto o moneda no coinciden con el pago ${pago.id}`);
      return pago.id;
    }
    const intent = typeof sesion.payment_intent === 'string' ? sesion.payment_intent : sesion.payment_intent?.id ?? null;
    await acreditar(pago.id, intent, { sesion: sesion.id, email: sesion.customer_details?.email ?? null, pais: sesion.customer_details?.address?.country ?? null });
  } else if (sesion.status === 'expired') {
    await rechazar(pago.id, { motivo: 'sesión vencida' });
  }
  return pago.id;
}

async function mp(camino: string, init?: RequestInit): Promise<any> {
  if (!config.mpToken) throw new ErrorHttp(503, 'Mercado Pago no está disponible.');
  const r = await fetch(`https://api.mercadopago.com${camino}`, {
    ...init,
    headers: { Authorization: `Bearer ${config.mpToken}`, 'Content-Type': 'application/json', ...(init?.headers || {}) },
    signal: AbortSignal.timeout(20_000),
  });
  const texto = await r.text();
  if (!r.ok) {
    console.error(`[pagos] Mercado Pago ${camino} → ${r.status}: ${texto.slice(0, 400)}`);
    throw new ErrorHttp(502, 'Mercado Pago no respondió bien. Probá de nuevo en un momento.');
  }
  return texto ? JSON.parse(texto) : null;
}

async function verificarMercadoPago(paymentId: string): Promise<string | null> {
  if (!/^\d{1,20}$/.test(paymentId)) return null;
  const pagoMp = await mp(`/v1/payments/${paymentId}`);
  const pagoId = String(pagoMp.external_reference || '');
  if (!/^[0-9a-f-]{36}$/.test(pagoId)) return null;
  const pago = await q1('select * from pagos where id = $1 and proveedor = $2', [pagoId, 'mercadopago']);
  if (!pago) return null;
  const detalle = { payment_id: pagoMp.id, status: pagoMp.status, status_detail: pagoMp.status_detail, medio: pagoMp.payment_type_id };
  if (pagoMp.status === 'approved') {
    if (Math.round(Number(pagoMp.transaction_amount) * 100) !== pago.monto_centavos || pagoMp.currency_id !== pago.moneda) {
      console.error(`[pagos] Mercado Pago ${paymentId}: monto o moneda no coinciden con el pago ${pago.id}`);
      return pago.id;
    }
    await acreditar(pago.id, String(pagoMp.id), detalle);
  } else if (pagoMp.status === 'refunded' || pagoMp.status === 'charged_back') {
    await reembolsar(pago.id);
  } else if (pagoMp.status === 'rejected' || pagoMp.status === 'cancelled') {
    await rechazar(pago.id, detalle);
  }
  return pago.id;
}

// ---------------------------------------------------------------------------
// Iniciar un pago
// ---------------------------------------------------------------------------

ruta('POST', '/api/pagos/iniciar', { acceso: 'usuario', limite: { max: 20, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  const d = z.object({
    slug: z.string().max(120),
    proveedor: z.enum(['stripe', 'mercadopago', 'simulado']),
    whatsapp: whatsapp.optional(),
    beca: z.string().trim().toUpperCase().max(40).optional(),
  }).parse(c.body);
  // El monto sale del precio vigente en el servidor (con el vencimiento del descuento), nunca del navegador.
  const curso = await q1(`select *, ${PRECIO_ARS('cursos')} as precio_vigente_ars, ${DESCUENTO_HASTA('cursos')} as descuento_vigente_hasta from cursos where slug = $1 and estado = 'publicado'`, [d.slug]);
  if (!curso) throw new ErrorHttp(404, 'Ese curso no existe.');
  if (d.whatsapp) await q('update usuarios set whatsapp = $2 where id = $1', [c.usuario.id, d.whatsapp]);
  // En vivo, el WhatsApp es para mandar el enlace de Zoom y los recordatorios.
  if (curso.modalidad === 'en_vivo' && !d.whatsapp) {
    const u = await q1('select whatsapp from usuarios where id = $1', [c.usuario.id]);
    if (!u?.whatsapp) throw new ErrorHttp(400, 'Dejanos tu WhatsApp para mandarte el enlace de Zoom y los recordatorios.');
  }
  if (curso.es_gratis) throw new ErrorHttp(400, 'Este curso es gratuito: no hace falta pagar.');
  const insc = await q1('select estado from inscripciones where usuario_id = $1 and curso_id = $2', [c.usuario.id, curso.id]);
  if (insc?.estado === 'activa') throw new ErrorHttp(409, 'Ya estás inscripto en este curso.');
  await controlarCupo(curso.id);

  // Código de beca: el monto sale de la tabla, nunca del navegador.
  let beca: { codigo: string; porcentaje: number; monto_ars_centavos: number; compartido: boolean } | null = null;
  if (d.beca) {
    beca = await reservarBeca(d.beca, curso.id, c.usuario.id);
    if (beca.porcentaje === 100) {
      await transaccion(async (cl) => {
        await cl.query(
          `insert into inscripciones (usuario_id, curso_id, origen) values ($1, $2, 'admin')
           on conflict (usuario_id, curso_id) do update set estado = 'activa', origen = excluded.origen`,
          [c.usuario.id, curso.id],
        );
        await cl.query('update codigos_beca set usado_at = now() where codigo = $1', [beca!.codigo]);
      });
      console.log(`[pagos] beca completa ${beca.codigo} → ${c.usuario.email} / ${curso.slug}`);
      correoInscripcion(c.usuario.email, c.usuario.nombre, curso.titulo, curso.slug).catch(() => {});
      return { url: `${config.appUrl}/aprender/${curso.slug}`, inscripto: true };
    }
    if (d.proveedor === 'stripe') throw new ErrorHttp(400, 'La beca se paga con Mercado Pago.');
  }

  const moneda = beca || d.proveedor === 'mercadopago' || (d.proveedor === 'simulado' && !curso.precio_usd_centavos) ? 'ARS' : 'USD';
  const monto: number = beca ? beca.monto_ars_centavos : moneda === 'ARS' ? curso.precio_vigente_ars : curso.precio_usd_centavos;
  if (!monto) throw new ErrorHttp(400, 'Este curso no se puede pagar por ese medio.');
  if (d.proveedor === 'simulado' && !config.pagosSimulados) throw new ErrorHttp(404, 'No existe.');

  const pago = await q1(
    `insert into pagos (usuario_id, curso_id, proveedor, moneda, monto_centavos, codigo_beca) values ($1, $2, $3, $4, $5, $6) returning id`,
    [c.usuario.id, curso.id, d.proveedor, moneda, monto, beca?.codigo ?? null],
  );
  const vuelta = `${config.appUrl}/pago/resultado?proveedor=${d.proveedor}&pago=${pago.id}`;
  let url: string;
  let ref: string | null = null;

  if (d.proveedor === 'stripe') {
    const sesion = await stripe().checkout.sessions.create({
      mode: 'payment',
      customer_email: c.usuario.email,
      client_reference_id: pago.id,
      metadata: { pago_id: pago.id, curso: curso.slug },
      line_items: [{
        quantity: 1,
        price_data: { currency: 'usd', unit_amount: monto, product_data: { name: curso.titulo, description: curso.descripcion_corta || undefined } },
      }],
      success_url: `${vuelta}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${config.appUrl}/cursos/${curso.slug}`,
    });
    url = sesion.url!;
    ref = sesion.id;
  } else if (d.proveedor === 'mercadopago') {
    const https = config.appUrl.startsWith('https://');
    const pref = await mp('/checkout/preferences', {
      method: 'POST',
      body: JSON.stringify({
        items: [{ id: curso.slug, title: beca ? `${curso.titulo} (${beca.compartido ? 'precio especial' : `beca ${beca.porcentaje} %`})` : curso.titulo, quantity: 1, unit_price: monto / 100, currency_id: 'ARS' }],
        payer: { email: c.usuario.email, name: c.usuario.nombre, surname: c.usuario.apellido },
        external_reference: pago.id,
        back_urls: { success: vuelta, pending: vuelta, failure: vuelta },
        // Mercado Pago solo acepta la vuelta automática y los avisos hacia direcciones https.
        ...(https ? { auto_return: 'approved', notification_url: `${config.appUrl}/api/webhooks/mercadopago` } : {}),
        statement_descriptor: 'MARCO ROSSI CURSOS',
        // Con descuento, el link de pago vence con el descuento: después se cobra el precio de lista.
        ...(moneda === 'ARS' && curso.descuento_vigente_hasta ? { expires: true, expiration_date_to: horaArgentina(new Date(curso.descuento_vigente_hasta)) } : {}),
      }),
    });
    // Con token de prueba (TEST-...) corresponde el checkout de pruebas.
    url = config.mpToken.startsWith('TEST-') ? pref.sandbox_init_point || pref.init_point : pref.init_point;
    ref = pref.id;
  } else {
    url = `${config.appUrl}/pago/simulado?pago=${pago.id}`;
  }

  await q('update pagos set ref_externa = $2 where id = $1', [pago.id, ref]);
  return { url };
});

/** Valida el código. Los individuales quedan atados a la primera cuenta que los usa; los compartidos sirven para todos, una vez por cuenta. */
async function reservarBeca(codigo: string, cursoId: string, usuarioId: string) {
  const b = await q1(
    `update codigos_beca set usuario_id = case when compartido then usuario_id else coalesce(usuario_id, $3) end
      where codigo = $1 and curso_id = $2 and (compartido or usuario_id is null or usuario_id = $3)
      returning codigo, porcentaje, monto_ars_centavos, usado_at, vence_at, compartido`,
    [codigo, cursoId, usuarioId],
  );
  if (!b) throw new ErrorHttp(400, 'Ese código no es válido para este curso o ya lo usó otra cuenta.');
  if (b.vence_at && new Date(b.vence_at) <= new Date()) throw new ErrorHttp(400, 'Ese código ya venció.');
  if (b.compartido) {
    if (b.porcentaje === 100) throw new ErrorHttp(400, 'Ese código no es válido.');
    return b as { codigo: string; porcentaje: number; monto_ars_centavos: number; compartido: boolean };
  }
  const pagado = await q1(`select 1 from pagos where codigo_beca = $1 and estado = 'aprobado'`, [codigo]);
  if (b.usado_at || pagado) throw new ErrorHttp(409, 'Ese código ya se usó.');
  return b as { codigo: string; porcentaje: number; monto_ars_centavos: number; compartido: boolean };
}

// Qué da un código, para mostrarlo antes de pagar. No revela a quién se le dio.
ruta('GET', '/api/becas/:codigo', { limite: { max: 60, ventanaSeg: 600 } }, async (c: Ctx) => {
  const codigo = String(c.params.codigo || '').trim().toUpperCase().slice(0, 40);
  const b = await q1(
    `select b.porcentaje, b.monto_ars_centavos, b.compartido, b.vence_at from codigos_beca b join cursos c on c.id = b.curso_id
      where b.codigo = $1 and c.slug = $2 and (b.vence_at is null or b.vence_at > now())`,
    [codigo, String(c.url.searchParams.get('curso') || '')],
  );
  if (!b) throw new ErrorHttp(404, 'Ese código no es válido para este curso o ya venció.');
  return { gratis: b.porcentaje === 100, monto_ars_centavos: b.monto_ars_centavos, compartido: b.compartido };
});

/** «2026-12-16T00:00:00.000-03:00»: el formato que pide Mercado Pago para los vencimientos. */
function horaArgentina(d: Date): string {
  const ar = new Date(d.getTime() - 3 * 3600_000);
  return `${ar.toISOString().slice(0, 23)}-03:00`;
}

// La vuelta del alumno: consulta al proveedor y responde cómo quedó.
ruta('POST', '/api/pagos/confirmar', { acceso: 'usuario', limite: { max: 60, ventanaSeg: 600 } }, async (c: CtxUsuario) => {
  const d = z.object({
    pago: z.string().regex(/^[0-9a-f-]{36}$/),
    session_id: z.string().max(200).optional(),
    payment_id: z.string().max(40).optional(),
  }).parse(c.body);
  const propio = await q1('select id, proveedor, estado, ref_externa from pagos where id = $1 and usuario_id = $2', [d.pago, c.usuario.id]);
  if (!propio) throw new ErrorHttp(404, 'Ese pago no existe.');

  if (propio.estado === 'pendiente') {
    try {
      if (propio.proveedor === 'stripe' && propio.ref_externa) await verificarStripe(propio.ref_externa);
      if (propio.proveedor === 'mercadopago' && d.payment_id) {
        const verificado = await verificarMercadoPago(d.payment_id);
        if (verificado && verificado !== propio.id) throw new ErrorHttp(400, 'Ese pago no corresponde.');
      }
    } catch (e) {
      if (e instanceof ErrorHttp && e.status === 400) throw e;
      console.error('[pagos] no se pudo confirmar:', (e as Error).message); // el webhook lo resuelve después
    }
  }
  return q1(
    `select p.estado, p.proveedor, c.slug, c.titulo from pagos p join cursos c on c.id = p.curso_id where p.id = $1`,
    [propio.id],
  );
});

ruta('POST', '/api/pagos/simulado/:id/aprobar', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  if (!config.pagosSimulados) throw new ErrorHttp(404, 'No existe.');
  const pago = await q1(`select id from pagos where id = $1 and usuario_id = $2 and proveedor = 'simulado'`, [c.params.id, c.usuario.id]);
  if (!pago) throw new ErrorHttp(404, 'Ese pago no existe.');
  await acreditar(pago.id, `sim_${Date.now()}`, { simulado: true });
});

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------

async function yaProcesado(proveedor: string, eventoId: string) {
  return Boolean(await q1('select 1 from eventos_webhook where proveedor = $1 and evento_id = $2', [proveedor, eventoId]));
}
const marcarProcesado = (proveedor: string, eventoId: string) =>
  q('insert into eventos_webhook (proveedor, evento_id) values ($1, $2) on conflict do nothing', [proveedor, eventoId]);

ruta('POST', '/api/webhooks/stripe', { crudo: true }, async (c: Ctx) => {
  if (!config.stripeKey || !config.stripeWebhookSecret) throw new ErrorHttp(503, 'Stripe no está configurado.');
  let evento: Stripe.Event;
  try {
    evento = stripe().webhooks.constructEvent(c.crudo, String(c.req.headers['stripe-signature'] || ''), config.stripeWebhookSecret);
  } catch {
    throw new ErrorHttp(400, 'Firma inválida.');
  }
  if (await yaProcesado('stripe', evento.id)) return { ok: true };

  // Si algo falla acá, respondemos 500 y Stripe reintenta: el evento no se marca como procesado.
  switch (evento.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
    case 'checkout.session.expired':
      await verificarStripe(evento.data.object.id);
      break;
    case 'checkout.session.async_payment_failed': {
      const pagoId = evento.data.object.metadata?.pago_id;
      if (pagoId) await rechazar(pagoId, { motivo: 'pago diferido rechazado' });
      break;
    }
    case 'charge.refunded':
    case 'charge.dispute.created': {
      const obj = evento.data.object as any;
      const total = evento.type === 'charge.dispute.created' || obj.refunded === true;
      const intent = typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.payment_intent?.id;
      if (total && intent) {
        const pago = await q1(`select id from pagos where proveedor = 'stripe' and pago_externo_id = $1`, [intent]);
        if (pago) await reembolsar(pago.id);
      }
      break;
    }
  }
  await marcarProcesado('stripe', evento.id);
  return { ok: true };
});

/** Firma de Mercado Pago: HMAC-SHA256 de «id:<data.id>;request-id:<x-request-id>;ts:<ts>;». */
function firmaMpValida(c: Ctx, dataId: string): boolean {
  const partes = Object.fromEntries(
    String(c.req.headers['x-signature'] || '').split(',').map((p) => p.trim().split('=') as [string, string]),
  );
  if (!partes.ts || !partes.v1) return false;
  const manifiesto = `id:${dataId.toLowerCase()};request-id:${c.req.headers['x-request-id'] || ''};ts:${partes.ts};`;
  const esperado = createHmac('sha256', config.mpWebhookSecret).update(manifiesto).digest();
  const recibido = Buffer.from(partes.v1, 'hex');
  return recibido.length === esperado.length && timingSafeEqual(recibido, esperado);
}

ruta('POST', '/api/webhooks/mercadopago', { crudo: true }, async (c: Ctx) => {
  if (!config.mpToken) throw new ErrorHttp(503, 'Mercado Pago no está configurado.');
  let cuerpo: any = {};
  try { cuerpo = c.crudo ? JSON.parse(c.crudo) : {}; } catch { /* algunos avisos llegan solo por la dirección */ }
  const tipo = cuerpo.type || c.url.searchParams.get('type') || c.url.searchParams.get('topic');
  const dataId = String(cuerpo.data?.id || c.url.searchParams.get('data.id') || c.url.searchParams.get('id') || '');
  if (tipo !== 'payment' || !dataId) return responderJson(c.res, 200, { ok: true }); // otros avisos no nos interesan

  if (config.mpWebhookSecret && !firmaMpValida(c, dataId)) throw new ErrorHttp(401, 'Firma inválida.');
  // Con o sin firma, el estado real se le pregunta a Mercado Pago con nuestro token.
  await verificarMercadoPago(dataId);
  return { ok: true };
});

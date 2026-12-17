// Cursos en vivo: QR de asistencia y consignas durante el encuentro, «Mis aportes» del alumno
// y test de nivelación (no cuenta para el certificado).

import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { encode } from 'uqr';
import { ruta, ErrorHttp, type CtxUsuario } from './http';
import { q, q1, transaccion } from './db';
import { config } from './config';
import { cursoParaCursar } from './cursos';
import { emitirSiCorresponde } from './certificados';
import { hastaNivelacion } from './nivelacion';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = (v: string) => { if (!UUID.test(v)) throw new ErrorHttp(404, 'No existe.'); return v; };
const admin = { acceso: 'admin' as const };

// Sin 0/O ni 1/I: se dicta en voz alta o se copia de la pantalla del Zoom.
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const nuevoCodigo = () => Array.from({ length: 6 }, () => LETRAS[randomInt(LETRAS.length)]).join('');
const normalizar = (codigo: string) => codigo.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);

// ---------------------------------------------------------------------------
// Alumno, durante el encuentro
// ---------------------------------------------------------------------------

async function encuentroPorCodigo(c: CtxUsuario, codigo: string) {
  const m = await q1(
    `select m.id, m.titulo, m.vivo_abierto, m.curso_id, m.paso_actual, cu.titulo as curso_titulo, cu.slug,
            exists (select 1 from inscripciones i where i.curso_id = m.curso_id and i.usuario_id = $2 and i.estado = 'activa') as inscripto
       from modulos m join cursos cu on cu.id = m.curso_id where m.codigo_vivo = $1`,
    [normalizar(codigo), c.usuario.id],
  );
  if (!m) throw new ErrorHttp(404, 'Ese código no existe. Revisá las letras que se ven en la pantalla.');
  if (!m.inscripto && c.usuario.rol !== 'admin') throw new ErrorHttp(403, 'No estás inscripto en este curso. Entrá con la cuenta con la que te inscribiste.', 'sin_inscripcion');
  return m;
}

/** Registra la asistencia (una por encuentro) y emite el certificado si con eso completó el curso. */
async function registrarAsistencia(usuarioId: string, moduloId: string, cursoId: string, origen: 'qr' | 'manual' = 'qr') {
  const nueva = await q1(
    `insert into asistencias (usuario_id, modulo_id, curso_id, origen) values ($1, $2, $3, $4)
     on conflict do nothing returning usuario_id`,
    [usuarioId, moduloId, cursoId, origen],
  );
  return nueva ? emitirSiCorresponde(usuarioId, cursoId) : null;
}

// Al escanear el QR y después cada pocos segundos: marca la asistencia y trae la consigna abierta.
ruta('POST', '/api/vivo/:codigo', { acceso: 'usuario', limite: { max: 300, ventanaSeg: 600 } }, async (c: CtxUsuario) => {
  const m = await encuentroPorCodigo(c, c.params.codigo);
  let certificado: string | null = null;
  if (m.vivo_abierto && m.inscripto) certificado = await registrarAsistencia(c.usuario.id, m.id, m.curso_id);
  const presente = !!(await q1('select 1 from asistencias where usuario_id = $1 and modulo_id = $2', [c.usuario.id, m.id]));
  const consigna = m.vivo_abierto
    ? await q1(
      `select co.id, co.tipo, co.enunciado, co.opciones, a.texto as mi_texto, a.opcion as mi_opcion
         from consignas co left join aportes a on a.consigna_id = co.id and a.usuario_id = $2
        where co.modulo_id = $1 and co.abierta order by co.created_at desc limit 1`,
      [m.id, c.usuario.id],
    )
    : null;
  return {
    encuentro: { titulo: m.titulo, abierto: m.vivo_abierto },
    curso: { titulo: m.curso_titulo, slug: m.slug },
    presente,
    consigna,
    certificado,
    pasos: await pasosDe(m.id),
    paso_actual: m.vivo_abierto ? m.paso_actual : null,
    hechos: (await q(
      'select h.paso_id from pasos_hechos h join pasos p on p.id = h.paso_id where p.modulo_id = $1 and h.usuario_id = $2',
      [m.id, c.usuario.id],
    )).map((h) => h.paso_id),
  };
});

ruta('POST', '/api/vivo/consignas/:id/responder', { acceso: 'usuario', limite: { max: 60, ventanaSeg: 600 } }, async (c: CtxUsuario) => {
  const d = z.object({
    texto: z.string().trim().max(3000).optional(),
    opcion: z.number().int().min(0).optional(),
  }).parse(c.body);
  const co = await q1(
    `select co.id, co.tipo, co.opciones, co.abierta, co.modulo_id, co.curso_id, m.vivo_abierto,
            exists (select 1 from inscripciones i where i.curso_id = co.curso_id and i.usuario_id = $2 and i.estado = 'activa') as inscripto
       from consignas co join modulos m on m.id = co.modulo_id where co.id = $1`,
    [id(c.params.id), c.usuario.id],
  );
  if (!co) throw new ErrorHttp(404, 'Esa consigna no existe.');
  if (!co.inscripto) throw new ErrorHttp(403, 'No estás inscripto en este curso.');
  if (!co.abierta || !co.vivo_abierto) throw new ErrorHttp(409, 'Esta consigna ya se cerró.');
  if (co.tipo === 'texto' && !d.texto) throw new ErrorHttp(400, 'Escribí tu respuesta.');
  if (co.tipo === 'opcion' && (d.opcion === undefined || d.opcion >= co.opciones.length)) throw new ErrorHttp(400, 'Elegí una opción.');
  await q(
    `insert into aportes (consigna_id, usuario_id, texto, opcion) values ($1, $2, $3, $4)
     on conflict (consigna_id, usuario_id) do update set texto = excluded.texto, opcion = excluded.opcion, updated_at = now()`,
    [co.id, c.usuario.id, co.tipo === 'texto' ? d.texto : '', co.tipo === 'opcion' ? d.opcion : null],
  );
  // Participar es estar presente.
  const certificado = await registrarAsistencia(c.usuario.id, co.modulo_id, co.curso_id);
  return { ok: true, certificado };
});

// ---------------------------------------------------------------------------
// Paso a paso: lo que se hace en cada encuentro, con botones a cada IA y el pedido para copiar
// ---------------------------------------------------------------------------

const CAMPOS_PASO = 'p.id, p.modulo_id, p.orden, p.titulo, p.texto, p.pedido, p.enlaces, p.guia_url, p.control';

function pasosDe(moduloId: string) {
  return q(`select ${CAMPOS_PASO} from pasos p where p.modulo_id = $1 order by p.orden, p.created_at`, [moduloId]);
}

// Para el docente: además, cuántos alumnos marcaron «Lo hice» en cada paso.
function pasosConAvance(moduloId: string) {
  return q(
    `select ${CAMPOS_PASO}, (select count(*)::int from pasos_hechos h where h.paso_id = p.id) as hechos
       from pasos p where p.modulo_id = $1 order by p.orden, p.created_at`,
    [moduloId],
  );
}

// En el aula (la computadora, donde tienen abierta su IA): los pasos de cada encuentro y cuál se está haciendo.
ruta('GET', '/api/aprender/:slug/pasos', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  const curso = await cursoParaCursar(c, c.params.slug);
  const [pasos, actuales, hechos] = await Promise.all([
    q(`select ${CAMPOS_PASO} from pasos p join modulos m on m.id = p.modulo_id where p.curso_id = $1 order by m.orden, p.orden, p.created_at`, [curso.id]),
    q(`select id, paso_actual from modulos where curso_id = $1 and paso_actual is not null and vivo_abierto`, [curso.id]),
    q('select h.paso_id from pasos_hechos h join pasos p on p.id = h.paso_id where p.curso_id = $1 and h.usuario_id = $2', [curso.id, c.usuario.id]),
  ]);
  return { pasos, actuales: Object.fromEntries(actuales.map((m) => [m.id, m.paso_actual])), hechos: hechos.map((h) => h.paso_id) };
});

// «Lo hice»: el alumno marca (o desmarca) un paso. Vale también después de la clase.
ruta('POST', '/api/pasos/:id/hecho', { acceso: 'usuario', limite: { max: 300, ventanaSeg: 600 } }, async (c: CtxUsuario) => {
  const { hecho } = z.object({ hecho: z.boolean() }).parse(c.body);
  const p = await q1(
    `select p.id, exists (select 1 from inscripciones i where i.curso_id = p.curso_id and i.usuario_id = $2 and i.estado = 'activa') as inscripto
       from pasos p where p.id = $1`,
    [id(c.params.id), c.usuario.id],
  );
  if (!p) throw new ErrorHttp(404, 'Ese paso no existe.');
  if (!p.inscripto && c.usuario.rol !== 'admin') throw new ErrorHttp(403, 'No estás inscripto en este curso.', 'sin_inscripcion');
  if (hecho) await q('insert into pasos_hechos (paso_id, usuario_id) values ($1, $2) on conflict do nothing', [p.id, c.usuario.id]);
  else await q('delete from pasos_hechos where paso_id = $1 and usuario_id = $2', [p.id, c.usuario.id]);
  return { hecho };
});

// «Mis aportes»: lo que respondió en cada encuentro.
ruta('GET', '/api/aprender/:slug/aportes', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  const curso = await cursoParaCursar(c, c.params.slug);
  return {
    aportes: await q(
      `select co.id, co.tipo, co.enunciado, co.opciones, a.texto, a.opcion, a.updated_at, m.id as modulo_id, m.titulo as encuentro
         from aportes a join consignas co on co.id = a.consigna_id join modulos m on m.id = co.modulo_id
        where a.usuario_id = $1 and co.curso_id = $2 order by m.orden, co.created_at`,
      [c.usuario.id, curso.id],
    ),
  };
});

// ---------------------------------------------------------------------------
// Administración: modo clase
// ---------------------------------------------------------------------------

async function moduloAdmin(moduloId: string) {
  const m = await q1(
    `select m.id, m.titulo, m.inicio, m.fin, m.codigo_vivo, m.vivo_abierto, m.paso_actual, m.curso_id, cu.titulo as curso_titulo, cu.slug
       from modulos m join cursos cu on cu.id = m.curso_id where m.id = $1`,
    [id(moduloId)],
  );
  if (!m) throw new ErrorHttp(404, 'Ese encuentro no existe.');
  return m;
}

ruta('GET', '/api/admin/modulos/:id/vivo', admin, async (c: CtxUsuario) => {
  const m = await moduloAdmin(c.params.id);
  const alumnos = await q(
    `select u.id, u.nombre, u.apellido, a.origen, a.created_at as presente_desde
       from inscripciones i join usuarios u on u.id = i.usuario_id
       left join asistencias a on a.usuario_id = u.id and a.modulo_id = $2
      where i.curso_id = $1 and i.estado = 'activa' order by a.created_at nulls last, u.apellido, u.nombre`,
    [m.curso_id, m.id],
  );
  const consignas = await q(
    `select co.id, co.tipo, co.enunciado, co.opciones, co.abierta, co.created_at,
            coalesce((select json_agg(json_build_object('nombre', u.nombre || ' ' || u.apellido, 'texto', a.texto, 'opcion', a.opcion) order by a.updated_at)
                        from aportes a join usuarios u on u.id = a.usuario_id where a.consigna_id = co.id), '[]') as respuestas
       from consignas co where co.modulo_id = $1 order by co.created_at desc`,
    [m.id],
  );
  // Recursos del encuentro (adjuntos de sus clases): la «M» de la proyección los muestra en pantalla.
  const recursos = await q(
    `select a.id, a.nombre, a.mime from archivos a join clases cl on cl.id = a.clase_id
      where cl.modulo_id = $1 and a.tipo = 'adjunto' and a.estado = 'listo' order by cl.orden, a.created_at`,
    [m.id],
  );
  return { encuentro: m, alumnos, consignas, pasos: await pasosConAvance(m.id), recursos };
});

ruta('POST', '/api/admin/modulos/:id/vivo', admin, async (c: CtxUsuario) => {
  const { abierto } = z.object({ abierto: z.boolean() }).parse(c.body);
  const m = await moduloAdmin(c.params.id);
  let codigo = m.codigo_vivo as string | null;
  for (let intento = 0; !codigo && intento < 5; intento++) {
    const prueba = nuevoCodigo();
    const r = await q1('update modulos set codigo_vivo = $2 where id = $1 and codigo_vivo is null and not exists (select 1 from modulos where codigo_vivo = $2) returning codigo_vivo', [m.id, prueba]);
    codigo = r?.codigo_vivo ?? (await q1('select codigo_vivo from modulos where id = $1', [m.id]))?.codigo_vivo ?? null;
  }
  if (!codigo) throw new ErrorHttp(500, 'No se pudo generar el código. Probá de nuevo.');
  await q('update modulos set vivo_abierto = $2 where id = $1', [m.id, abierto]);
  if (!abierto) await q('update consignas set abierta = false, cerrada_at = now() where modulo_id = $1 and abierta', [m.id]);
  return { codigo, abierto };
});

// El QR que se muestra en la pantalla compartida del Zoom.
ruta('GET', '/api/admin/modulos/:id/qr.svg', admin, async (c: CtxUsuario) => {
  const m = await moduloAdmin(c.params.id);
  if (!m.codigo_vivo) throw new ErrorHttp(409, 'Primero abrí la asistencia del encuentro.');
  const enlace = `${config.appUrl}/vivo/${m.codigo_vivo}`;
  const qr = encode(enlace, { ecc: 'M', border: 2 });
  let caminos = '';
  for (let f = 0; f < qr.size; f++) for (let k = 0; k < qr.size; k++) if (qr.data[f][k]) caminos += `M${k} ${f}h1v1h-1z`;
  c.res.setHeader('Content-Type', 'image/svg+xml');
  c.res.setHeader('Cache-Control', 'private, no-store');
  c.res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${qr.size} ${qr.size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${caminos}" fill="#01101E"/></svg>`);
});

const esquemaConsigna = z.object({
  tipo: z.enum(['texto', 'opcion']),
  enunciado: z.string().trim().min(3, 'Escribí la consigna.').max(600),
  opciones: z.array(z.string().trim().min(1, 'Hay una opción vacía.').max(200)).max(6).default([]),
}).refine((d) => d.tipo === 'texto' || d.opciones.length >= 2, 'Para una votación hacen falta al menos 2 opciones.');

ruta('POST', '/api/admin/modulos/:id/consignas', admin, async (c: CtxUsuario) => {
  const d = esquemaConsigna.parse(c.body);
  const m = await moduloAdmin(c.params.id);
  if (!m.vivo_abierto) throw new ErrorHttp(409, 'Primero abrí la asistencia del encuentro.');
  // Una sola consigna abierta por vez: es la que ven los alumnos en el celular.
  await q('update consignas set abierta = false, cerrada_at = now() where modulo_id = $1 and abierta', [m.id]);
  const nueva = await q1(
    `insert into consignas (modulo_id, curso_id, tipo, enunciado, opciones) values ($1, $2, $3, $4, $5) returning id`,
    [m.id, m.curso_id, d.tipo, d.enunciado, JSON.stringify(d.tipo === 'opcion' ? d.opciones : [])],
  );
  return { id: nueva.id };
});

ruta('PATCH', '/api/admin/consignas/:id', admin, async (c: CtxUsuario) => {
  const { abierta } = z.object({ abierta: z.boolean() }).parse(c.body);
  const co = await q1('select id, modulo_id from consignas where id = $1', [id(c.params.id)]);
  if (!co) throw new ErrorHttp(404, 'Esa consigna no existe.');
  if (abierta) await q('update consignas set abierta = false, cerrada_at = now() where modulo_id = $1 and abierta', [co.modulo_id]);
  await q('update consignas set abierta = $2, cerrada_at = case when $2 then null else now() end where id = $1', [co.id, abierta]);
});

ruta('DELETE', '/api/admin/consignas/:id', admin, async (c: CtxUsuario) => {
  await q('delete from consignas where id = $1', [id(c.params.id)]);
});

const https = (u: string) => /^https:\/\//i.test(u);
const esquemaPaso = z.object({
  titulo: z.string().trim().min(3, 'Poné un título al paso.').max(140),
  texto: z.string().trim().max(2000).default(''),
  pedido: z.string().trim().max(4000).default(''),
  enlaces: z.array(z.object({
    ia: z.enum(['claude', 'chatgpt', 'gemini', 'otro']),
    texto: z.string().trim().min(1, 'Hay un botón sin texto.').max(80),
    url: z.string().trim().max(500).refine(https, 'Los enlaces tienen que empezar con https://'),
  })).max(8).default([]),
  guia_url: z.string().trim().max(500).refine((u) => u === '' || https(u), 'La guía tiene que empezar con https://').default(''),
  control: z.string().trim().max(3000).default(''),
});

ruta('POST', '/api/admin/modulos/:id/pasos', admin, async (c: CtxUsuario) => {
  const d = esquemaPaso.parse(c.body);
  const m = await moduloAdmin(c.params.id);
  const nuevo = await q1(
    `insert into pasos (modulo_id, curso_id, orden, titulo, texto, pedido, enlaces, guia_url, control)
     values ($1, $2, (select coalesce(max(orden), -1) + 1 from pasos where modulo_id = $1), $3, $4, $5, $6, nullif($7, ''), $8)
     returning id`,
    [m.id, m.curso_id, d.titulo, d.texto, d.pedido, JSON.stringify(d.enlaces), d.guia_url, d.control],
  );
  return { id: nuevo.id };
});

ruta('PATCH', '/api/admin/pasos/:id', admin, async (c: CtxUsuario) => {
  const d = esquemaPaso.parse(c.body);
  const p = await q1(
    `update pasos set titulo = $2, texto = $3, pedido = $4, enlaces = $5, guia_url = nullif($6, ''), control = $7, updated_at = now()
      where id = $1 returning id`,
    [id(c.params.id), d.titulo, d.texto, d.pedido, JSON.stringify(d.enlaces), d.guia_url, d.control],
  );
  if (!p) throw new ErrorHttp(404, 'Ese paso no existe.');
});

// Sube o baja un lugar: intercambia el orden con el vecino.
ruta('POST', '/api/admin/pasos/:id/mover', admin, async (c: CtxUsuario) => {
  const { hacia } = z.object({ hacia: z.enum(['arriba', 'abajo']) }).parse(c.body);
  const p = await q1('select id, modulo_id, orden from pasos where id = $1', [id(c.params.id)]);
  if (!p) throw new ErrorHttp(404, 'Ese paso no existe.');
  const todos = await q('select id from pasos where modulo_id = $1 order by orden, created_at', [p.modulo_id]);
  const i = todos.findIndex((x) => x.id === p.id);
  const j = hacia === 'arriba' ? i - 1 : i + 1;
  if (j < 0 || j >= todos.length) return;
  [todos[i], todos[j]] = [todos[j], todos[i]];
  await transaccion(async (cl) => {
    for (const [n, x] of todos.entries()) await cl.query('update pasos set orden = $2 where id = $1', [x.id, n]);
  });
});

ruta('DELETE', '/api/admin/pasos/:id', admin, async (c: CtxUsuario) => {
  await q('delete from pasos where id = $1', [id(c.params.id)]);
});

// El paso que se está haciendo: se les resalta a todos (null para no resaltar ninguno).
ruta('POST', '/api/admin/modulos/:id/paso-actual', admin, async (c: CtxUsuario) => {
  const { paso_id } = z.object({ paso_id: z.string().regex(UUID).nullable() }).parse(c.body);
  const m = await moduloAdmin(c.params.id);
  if (paso_id && !(await q1('select 1 from pasos where id = $1 and modulo_id = $2', [paso_id, m.id]))) {
    throw new ErrorHttp(404, 'Ese paso no es de este encuentro.');
  }
  await q('update modulos set paso_actual = $2 where id = $1', [m.id, paso_id]);
});

// Asistencia a mano: quien no pudo escanear, o una corrección.
ruta('POST', '/api/admin/modulos/:id/asistencia', admin, async (c: CtxUsuario) => {
  const d = z.object({ usuario_id: z.string().regex(UUID), presente: z.boolean() }).parse(c.body);
  const m = await moduloAdmin(c.params.id);
  if (!(await q1(`select 1 from inscripciones where curso_id = $1 and usuario_id = $2 and estado = 'activa'`, [m.curso_id, d.usuario_id]))) {
    throw new ErrorHttp(404, 'Esa persona no está inscripta en el curso.');
  }
  if (d.presente) return { certificado: await registrarAsistencia(d.usuario_id, m.id, m.curso_id, 'manual') };
  if (await q1('select 1 from certificados where usuario_id = $1 and curso_id = $2 and revocado_at is null', [d.usuario_id, m.curso_id])) {
    throw new ErrorHttp(409, 'Ya tiene el certificado emitido: para sacarle la asistencia, primero revocalo.');
  }
  await q('delete from asistencias where usuario_id = $1 and modulo_id = $2', [d.usuario_id, m.id]);
  return { certificado: null };
});

// ---------------------------------------------------------------------------
// Test de nivelación: preguntas de perfil, sin respuestas correctas. Con las respuestas, Marco prepara los
// encuentros. Se pide hasta el día anterior al primer encuentro, pero queda abierto para quien llega tarde.
// ---------------------------------------------------------------------------

const esquemaRespuestas = z.record(
  z.string(),
  z.object({ opciones: z.array(z.number().int().min(0)).max(20), otro: z.string().trim().max(300).nullish() }),
);

ruta('GET', '/api/aprender/:slug/nivelacion', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  const curso = await cursoParaCursar(c, c.params.slug);
  const preguntas = await q(
    'select id, enunciado, opciones, multiple, con_otro from nivelacion_preguntas where curso_id = $1 and activa order by created_at, id',
    [curso.id],
  );
  const mias = await q1('select respuestas, updated_at from nivelaciones where usuario_id = $1 and curso_id = $2', [c.usuario.id, curso.id]);
  return {
    curso: { titulo: curso.titulo, slug: curso.slug },
    preguntas,
    respuestas: mias?.respuestas ?? null,
    respondido_at: mias?.updated_at ?? null,
    hasta: await hastaNivelacion(curso.id),
  };
});

ruta('POST', '/api/aprender/:slug/nivelacion', { acceso: 'usuario', limite: { max: 20, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  const { respuestas } = z.object({ respuestas: esquemaRespuestas }).parse(c.body);
  const curso = await cursoParaCursar(c, c.params.slug);
  const preguntas = await q('select id, opciones, multiple, con_otro from nivelacion_preguntas where curso_id = $1 and activa order by created_at, id', [curso.id]);
  if (!preguntas.length) throw new ErrorHttp(404, 'Este curso no tiene test de nivelación.');
  const limpias: Record<string, { opciones: number[]; otro: string | null }> = {};
  let faltan = 0;
  for (const p of preguntas) {
    const r = respuestas[p.id];
    const opciones = [...new Set(r?.opciones ?? [])].filter((o) => o < p.opciones.length).sort((a, b) => a - b);
    const otro = p.con_otro && typeof r?.otro === 'string' ? r.otro : null;
    if (otro === '') throw new ErrorHttp(400, 'Si elegís «Otro», contanos cuál.');
    if (!opciones.length && otro === null) { faltan++; continue; }
    if (!p.multiple && opciones.length + (otro !== null ? 1 : 0) > 1) throw new ErrorHttp(400, 'Una de las preguntas admite una sola respuesta.');
    limpias[p.id] = { opciones, otro };
  }
  if (faltan) throw new ErrorHttp(400, faltan === 1 ? 'Te falta responder 1 pregunta.' : `Te faltan responder ${faltan} preguntas.`);
  await q(
    `insert into nivelaciones (usuario_id, curso_id, respuestas) values ($1, $2, $3)
     on conflict (usuario_id, curso_id) do update set respuestas = excluded.respuestas, updated_at = now()`,
    [c.usuario.id, curso.id, JSON.stringify(limpias)],
  );
  return { ok: true };
});

const esquemaPregunta = z.object({
  enunciado: z.string().trim().min(5, 'Escribí la pregunta.').max(500),
  opciones: z.array(z.string().trim().min(1, 'Hay una opción vacía.').max(200)).min(2, 'Hacen falta al menos 2 opciones.').max(12, 'Hasta 12 opciones.'),
  multiple: z.boolean().default(false),
  con_otro: z.boolean().default(false),
  activa: z.boolean().default(true),
});

ruta('GET', '/api/admin/cursos/:id/nivelacion', admin, async (c: CtxUsuario) => {
  const cursoId = id(c.params.id);
  if (!(await q1('select 1 from cursos where id = $1', [cursoId]))) throw new ErrorHttp(404, 'Ese curso no existe.');
  return {
    preguntas: await q('select id, enunciado, opciones, multiple, con_otro, activa from nivelacion_preguntas where curso_id = $1 order by created_at, id', [cursoId]),
    respuestas: await q(
      `select u.nombre, u.apellido, u.email, n.respuestas, n.updated_at
         from nivelaciones n join usuarios u on u.id = n.usuario_id where n.curso_id = $1 order by n.updated_at desc`,
      [cursoId],
    ),
    inscriptos: (await q1(`select count(*)::int as n from inscripciones where curso_id = $1 and estado = 'activa'`, [cursoId])).n,
    hasta: await hastaNivelacion(cursoId),
  };
});

ruta('POST', '/api/admin/cursos/:id/nivelacion', admin, async (c: CtxUsuario) => {
  const { preguntas } = z.object({ preguntas: z.array(esquemaPregunta).min(1).max(30) }).parse(c.body);
  const cursoId = id(c.params.id);
  if (!(await q1('select 1 from cursos where id = $1', [cursoId]))) throw new ErrorHttp(404, 'Ese curso no existe.');
  for (const p of preguntas) {
    await q(
      'insert into nivelacion_preguntas (curso_id, enunciado, opciones, multiple, con_otro, activa) values ($1, $2, $3, $4, $5, $6)',
      [cursoId, p.enunciado, JSON.stringify(p.opciones), p.multiple, p.con_otro, p.activa],
    );
  }
});

ruta('PATCH', '/api/admin/nivelacion/:id', admin, async (c: CtxUsuario) => {
  const p = esquemaPregunta.parse(c.body);
  await q(
    'update nivelacion_preguntas set enunciado = $2, opciones = $3, multiple = $4, con_otro = $5, activa = $6 where id = $1',
    [id(c.params.id), p.enunciado, JSON.stringify(p.opciones), p.multiple, p.con_otro, p.activa],
  );
});

ruta('DELETE', '/api/admin/nivelacion/:id', admin, async (c: CtxUsuario) => {
  await q('delete from nivelacion_preguntas where id = $1', [id(c.params.id)]);
});

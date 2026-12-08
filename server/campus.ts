// Campus: dónde quedó cada alumno, preguntas por clase y avisos del curso.

import { z } from 'zod';
import { ruta, ErrorHttp, type CtxUsuario } from './http';
import { q, q1 } from './db';
import { config } from './config';
import { esCuentaDemo } from './auth';
import { cursoParaCursar } from './cursos';
import { correoAvisoCurso, correoPreguntaAdmin, correoRespuestaPregunta } from './correo';
import { pedirIA } from './ia';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = (v: string) => { if (!UUID.test(v)) throw new ErrorHttp(404, 'No existe.'); return v; };
const admin = { acceso: 'admin' as const };

/** La clase, si el usuario la puede cursar (inscripción activa y módulo habilitado) o es administrador. */
export async function claseCursable(c: CtxUsuario, claseId: string) {
  const cl = await q1(
    `select cl.id, cl.titulo, cl.curso_id, cu.titulo as curso_titulo, cu.slug,
            exists (select 1 from inscripciones i where i.curso_id = cl.curso_id and i.usuario_id = $2 and i.estado = 'activa') as inscripto,
            coalesce(m.disponible_desde > now(), false) as bloqueada
       from clases cl join cursos cu on cu.id = cl.curso_id join modulos m on m.id = cl.modulo_id
      where cl.id = $1`,
    [id(claseId), c.usuario.id],
  );
  if (!cl) throw new ErrorHttp(404, 'Esa clase no existe.');
  if (c.usuario.rol !== 'admin' && (!cl.inscripto || cl.bloqueada)) throw new ErrorHttp(403, 'No tenés acceso a esta clase.');
  return cl;
}

// ---------------------------------------------------------------------------
// Dónde quedó el alumno en cada video
// ---------------------------------------------------------------------------

ruta('PUT', '/api/clases/:id/posicion', { acceso: 'usuario', limite: { max: 400, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  const d = z.object({ segundos: z.number().min(0).max(86_400), duracion: z.number().min(0).max(86_400) }).parse(c.body);
  const cl = await claseCursable(c, c.params.id);
  await q(
    `insert into posiciones (usuario_id, clase_id, segundos, duracion) values ($1, $2, $3, $4)
     on conflict (usuario_id, clase_id) do update set segundos = excluded.segundos, duracion = excluded.duracion, updated_at = now()`,
    [c.usuario.id, cl.id, Math.round(d.segundos), Math.round(d.duracion)],
  );
  return { ok: true };
});

// ---------------------------------------------------------------------------
// Preguntas por clase (las ven todos los inscriptos; responde el docente)
// ---------------------------------------------------------------------------

const nombreCorto = (nombre: string, apellido: string) => `${nombre} ${(apellido || '').slice(0, 1)}${apellido ? '.' : ''}`.trim();

ruta('GET', '/api/clases/:id/preguntas', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  const cl = await claseCursable(c, c.params.id);
  const filas = await q(
    `select p.id, p.texto, p.respuesta, p.respondida_at, p.created_at, p.usuario_id = $2 as mia, u.nombre, u.apellido
       from preguntas_clase p join usuarios u on u.id = p.usuario_id
      where p.clase_id = $1 and (not p.oculta or p.usuario_id = $2) order by p.created_at`,
    [cl.id, c.usuario.id],
  );
  return {
    preguntas: filas.map((p) => ({
      id: p.id, texto: p.texto, respuesta: p.respuesta, respondida_at: p.respondida_at, created_at: p.created_at, mia: p.mia,
      autor: p.mia ? 'Vos' : nombreCorto(p.nombre, p.apellido),
    })),
  };
});

ruta('POST', '/api/clases/:id/preguntas', { acceso: 'usuario', limite: { max: 10, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  const { texto } = z.object({ texto: z.string().trim().min(8, 'Escribí la pregunta con un poco más de detalle.').max(2000) }).parse(c.body);
  const cl = await claseCursable(c, c.params.id);
  const p = await q1(
    `insert into preguntas_clase (clase_id, curso_id, usuario_id, texto) values ($1, $2, $3, $4) returning id`,
    [cl.id, cl.curso_id, c.usuario.id, texto],
  );
  if (c.usuario.rol !== 'admin') {
    const admins = await q(`select email from usuarios where rol = 'admin' and activo and email not like '%@cursos.demo'`);
    const alumno = `${c.usuario.nombre} ${c.usuario.apellido ?? ''}`.trim();
    for (const a of admins) void correoPreguntaAdmin(a.email, alumno, cl.curso_titulo, cl.titulo, texto);
  }
  return { id: p.id };
});

ruta('GET', '/api/admin/preguntas-clase', admin, async (c: CtxUsuario) => {
  const pendientes = c.url.searchParams.get('todas') !== '1';
  const filas = await q(
    `select p.id, p.texto, p.respuesta, p.oculta, p.created_at, p.respondida_at, p.clase_id,
            cl.titulo as clase, cu.titulo as curso, cu.slug, u.nombre, u.apellido, u.email
       from preguntas_clase p join clases cl on cl.id = p.clase_id join cursos cu on cu.id = p.curso_id join usuarios u on u.id = p.usuario_id
      where ${pendientes ? 'p.respuesta is null and not p.oculta' : 'true'}
      order by p.created_at desc limit 200`,
  );
  return { preguntas: filas };
});

ruta('POST', '/api/admin/preguntas-clase/:id/responder', admin, async (c: CtxUsuario) => {
  const { respuesta } = z.object({ respuesta: z.string().trim().min(2).max(6000) }).parse(c.body);
  const p = await q1(
    `update preguntas_clase set respuesta = $2, respondida_por = $3, respondida_at = now(), oculta = false where id = $1
     returning usuario_id, clase_id, curso_id`,
    [id(c.params.id), respuesta, c.usuario.id],
  );
  if (!p) throw new ErrorHttp(404, 'Esa pregunta no existe.');
  const d = await q1(
    `select u.email, u.nombre, cl.titulo as clase, cu.titulo as curso, cu.slug
       from usuarios u, clases cl, cursos cu where u.id = $1 and cl.id = $2 and cu.id = $3`,
    [p.usuario_id, p.clase_id, p.curso_id],
  );
  if (d && p.usuario_id !== c.usuario.id && !esCuentaDemo(c.usuario.email)) {
    void correoRespuestaPregunta(d.email, d.nombre, d.curso, d.slug, p.clase_id, d.clase);
  }
  return { ok: true };
});

ruta('POST', '/api/admin/preguntas-clase/:id/ocultar', admin, async (c: CtxUsuario) => {
  const { oculta } = z.object({ oculta: z.boolean() }).parse(c.body);
  await q(`update preguntas_clase set oculta = $2 where id = $1`, [id(c.params.id), oculta]);
  return { ok: true };
});

ruta('POST', '/api/admin/preguntas-clase/:id/proponer', { ...admin, limite: { max: 40, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  const p = await q1(
    `select p.texto, cl.titulo, cl.transcripcion, cl.material, cl.resumen
       from preguntas_clase p join clases cl on cl.id = p.clase_id where p.id = $1`,
    [id(c.params.id)],
  );
  if (!p) throw new ErrorHttp(404, 'Esa pregunta no existe.');
  const fuente = [p.resumen, p.material, p.transcripcion].filter(Boolean).join('\n\n').slice(0, 120_000);
  const respuesta = await pedirIA({
    uso: 'respuesta-pregunta',
    usuarioId: c.usuario.id,
    modelo: config.modeloEditor,
    maxTokens: 900,
    mensajes: [
      { role: 'system', content: 'Sos el docente de un curso para abogados de un estudio jurídico argentino (Marco Rossi). Respondés en primera persona, en español rioplatense, claro y breve, sin «¿» ni «¡» de apertura forzados ni fórmulas de bot. Te basás en el material de la clase; si la respuesta no está ahí, lo decís y respondés con criterio general, sin inventar normas ni fallos. No das asesoramiento sobre casos concretos.' },
      { role: 'user', content: `Pregunta de un alumno en la clase «${p.titulo}»:\n${p.texto}\n\nMaterial de la clase:\n${fuente || '(sin material cargado)'}\n\nEscribí la respuesta (texto plano, hasta 150 palabras).` },
    ],
  });
  return { respuesta };
});

// ---------------------------------------------------------------------------
// Avisos del curso
// ---------------------------------------------------------------------------

ruta('GET', '/api/aprender/:slug/avisos', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  const curso = await cursoParaCursar(c, c.params.slug);
  return { avisos: await q(`select id, titulo, texto, created_at from avisos where curso_id = $1 order by created_at desc limit 30`, [curso.id]) };
});

ruta('GET', '/api/admin/cursos/:id/avisos', admin, async (c: CtxUsuario) => ({
  avisos: await q(`select id, titulo, texto, enviados, created_at from avisos where curso_id = $1 order by created_at desc`, [id(c.params.id)]),
}));

ruta('POST', '/api/admin/cursos/:id/avisos', { ...admin, limite: { max: 10, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  const d = z.object({
    titulo: z.string().trim().min(3, 'Poné un título.').max(140),
    texto: z.string().trim().min(5, 'Escribí el aviso.').max(5000),
    mail: z.boolean(),
  }).parse(c.body);
  const curso = await q1('select id, titulo, slug from cursos where id = $1', [id(c.params.id)]);
  if (!curso) throw new ErrorHttp(404, 'Ese curso no existe.');
  if (d.mail && esCuentaDemo(c.usuario.email)) throw new ErrorHttp(403, 'La cuenta de prueba no puede mandar correos a los alumnos.');
  const aviso = await q1(
    `insert into avisos (curso_id, titulo, texto, autor_id) values ($1, $2, $3, $4) returning id`,
    [curso.id, d.titulo, d.texto, c.usuario.id],
  );
  let enviados = 0;
  let total = 0;
  if (d.mail) {
    const alumnos = await q(
      `select u.email, u.nombre from inscripciones i join usuarios u on u.id = i.usuario_id
        where i.curso_id = $1 and i.estado = 'activa' and u.activo`,
      [curso.id],
    );
    total = alumnos.length;
    for (const a of alumnos) {
      try {
        await correoAvisoCurso(a.email, a.nombre, curso.titulo, curso.slug, d.titulo, d.texto);
        enviados++;
      } catch (e) {
        console.error('[avisos] a', a.email, (e as Error).message);
      }
    }
    await q(`update avisos set enviados = $2 where id = $1`, [aviso.id, enviados]);
  }
  return { id: aviso.id, enviados, total };
});

ruta('DELETE', '/api/admin/avisos/:id', admin, async (c: CtxUsuario) => {
  await q(`delete from avisos where id = $1`, [id(c.params.id)]);
});

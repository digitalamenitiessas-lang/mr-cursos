// Mailing desde el panel: escribirle a un público (inscriptos de un curso, pagos sin terminar,
// alumnos o todos los registrados). Lo promocional respeta a quien pidió no recibir novedades.

import { z } from 'zod';
import { ruta, ErrorHttp, type Ctx, type CtxUsuario } from './http';
import { q, q1 } from './db';
import { config } from './config';
import { esCuentaDemo } from './auth';
import { correoMailing } from './correo';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const admin = { acceso: 'admin' as const };

export const PUBLICOS = ['curso', 'pendientes', 'alumnos', 'registrados'] as const;
type Publico = (typeof PUBLICOS)[number];

interface Destinatario { email: string; nombre: string; token_baja: string }

/** Las personas de cada público. «curso» es comunicación del curso: llega aunque hayan pedido no recibir novedades. */
async function destinatarios(publico: Publico, cursoId: string | null): Promise<Destinatario[]> {
  const base = `u.activo and u.email not like '%@cursos.demo'`;
  const novedades = `and not u.sin_novedades`;
  switch (publico) {
    case 'curso':
      if (!cursoId) throw new ErrorHttp(400, 'Elegí el curso.');
      return q(
        `select distinct u.email, u.nombre, u.token_baja from inscripciones i join usuarios u on u.id = i.usuario_id
          where i.curso_id = $1 and i.estado = 'activa' and ${base}`,
        [cursoId],
      );
    case 'pendientes':
      // Empezaron a pagar y no terminaron, ni se inscribieron después por otro medio.
      return q(
        `select distinct u.email, u.nombre, u.token_baja from pagos p join usuarios u on u.id = p.usuario_id
          where p.estado = 'pendiente' and ($1::uuid is null or p.curso_id = $1) and ${base} ${novedades}
            and not exists (select 1 from inscripciones i where i.usuario_id = u.id and i.curso_id = p.curso_id and i.estado = 'activa')`,
        [cursoId],
      );
    case 'alumnos':
      return q(
        `select distinct u.email, u.nombre, u.token_baja from inscripciones i join usuarios u on u.id = i.usuario_id
          where i.estado = 'activa' and ${base} ${novedades}`,
      );
    case 'registrados':
      return q(`select u.email, u.nombre, u.token_baja from usuarios u where ${base} ${novedades}`);
  }
}

const esquemaPublico = z.object({
  publico: z.enum(PUBLICOS),
  curso_id: z.string().regex(UUID).nullable().optional(),
});

ruta('GET', '/api/admin/mailing/destinatarios', admin, async (c: CtxUsuario) => {
  const d = esquemaPublico.parse({ publico: c.url.searchParams.get('publico'), curso_id: c.url.searchParams.get('curso_id') || null });
  const lista = await destinatarios(d.publico, d.curso_id ?? null);
  return { total: lista.length, muestra: lista.slice(0, 8).map((x) => x.nombre) };
});

ruta('GET', '/api/admin/mailing', admin, async () => ({
  mailings: await q(
    `select m.id, m.publico, m.asunto, m.total, m.enviados, m.terminado, m.created_at, c.titulo as curso
       from mailings m left join cursos c on c.id = m.curso_id order by m.created_at desc limit 30`,
  ),
}));

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

ruta('POST', '/api/admin/mailing', { ...admin, limite: { max: 20, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  const d = esquemaPublico.extend({
    asunto: z.string().trim().min(3, 'Escribí el asunto.').max(160),
    texto: z.string().trim().min(10, 'Escribí el mensaje.').max(8000),
    prueba: z.boolean().default(false),
  }).parse(c.body);
  if (esCuentaDemo(c.usuario.email)) throw new ErrorHttp(403, 'La cuenta de prueba no puede mandar correos.');
  const cursoId = d.curso_id ?? null;
  const curso = cursoId ? await q1('select id, slug, titulo from cursos where id = $1', [cursoId]) : null;
  if (cursoId && !curso) throw new ErrorHttp(404, 'Ese curso no existe.');
  // Con un curso elegido, el botón lleva al aula (inscriptos) o a la página del curso (el resto).
  const boton = curso
    ? d.publico === 'curso'
      ? { etiqueta: 'Ir al aula', enlace: `${config.appUrl}/aprender/${curso.slug}` }
      : { etiqueta: d.publico === 'pendientes' ? 'Completar mi inscripción' : 'Ver el curso', enlace: `${config.appUrl}/cursos/${curso.slug}` }
    : null;
  const conBaja = d.publico !== 'curso';

  if (d.prueba) {
    const yo = await q1('select token_baja from usuarios where id = $1', [c.usuario.id]);
    await correoMailing(c.usuario.email, c.usuario.nombre, d.asunto, d.texto, boton, conBaja ? yo.token_baja : null);
    return { prueba: true, total: 1 };
  }

  const lista = await destinatarios(d.publico, cursoId);
  if (!lista.length) throw new ErrorHttp(400, 'Ese público no tiene a nadie todavía.');
  const m = await q1(
    `insert into mailings (publico, curso_id, asunto, texto, total, autor_id) values ($1, $2, $3, $4, $5, $6) returning id`,
    [d.publico, cursoId, d.asunto, d.texto, lista.length, c.usuario.id],
  );
  // Se manda en segundo plano y de a uno, a menos de 2 por segundo (el tope del proveedor de correo).
  void (async () => {
    let enviados = 0;
    for (const p of lista) {
      try {
        await correoMailing(p.email, p.nombre, d.asunto, d.texto, boton, conBaja ? p.token_baja : null);
        enviados++;
        await q('update mailings set enviados = $2 where id = $1', [m.id, enviados]);
      } catch (e) {
        console.error('[mailing] a', p.email, (e as Error).message);
      }
      await espera(600);
    }
    await q('update mailings set terminado = true where id = $1', [m.id]);
  })().catch((e) => console.error('[mailing]', e));
  return { id: m.id, total: lista.length };
});

// Baja de las novedades: el enlace abre una página que pide confirmar (los antivirus del correo abren los enlaces solos).
ruta('POST', '/api/novedades/baja/:token', { limite: { max: 20, ventanaSeg: 600 } }, async (c: Ctx) => {
  const { recibir } = z.object({ recibir: z.boolean().default(false) }).parse(c.body ?? {});
  if (!UUID.test(c.params.token)) throw new ErrorHttp(404, 'Ese enlace no es válido.');
  const u = await q1('update usuarios set sin_novedades = $2 where token_baja = $1 returning email', [c.params.token, !recibir]);
  if (!u) throw new ErrorHttp(404, 'Ese enlace no es válido.');
  return { ok: true, recibir };
});

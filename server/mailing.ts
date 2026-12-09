// Mailing desde el panel: escribirle a un público (inscriptos de un curso, pagos sin terminar, registrados sin
// inscribirse, alumnos o todos los registrados) o a una sola persona. Lo promocional respeta a quien pidió no
// recibir novedades; antes de enviar se puede sacar a cualquiera de la lista.

import { z } from 'zod';
import { ruta, ErrorHttp, type Ctx, type CtxUsuario } from './http';
import { q, q1 } from './db';
import { config } from './config';
import { esCuentaDemo } from './auth';
import { correoMailing } from './correo';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const admin = { acceso: 'admin' as const };

export const PUBLICOS = ['curso', 'pendientes', 'sin_inscribir', 'alumnos', 'registrados', 'persona'] as const;
type Publico = (typeof PUBLICOS)[number];

interface Destinatario { id: string; email: string; nombre: string; apellido: string; whatsapp: string | null; sin_novedades: boolean; token_baja: string }

const CAMPOS = `u.id, u.email, u.nombre, u.apellido, u.whatsapp, u.sin_novedades, u.token_baja`;

/** Las personas de cada público. «curso» es comunicación del curso: llega aunque hayan pedido no recibir novedades. */
async function destinatarios(publico: Publico, cursoId: string | null, usuarioId: string | null = null): Promise<Destinatario[]> {
  const base = `u.activo and u.email not like '%@cursos.demo'`;
  const novedades = `and not u.sin_novedades`;
  switch (publico) {
    case 'curso':
      if (!cursoId) throw new ErrorHttp(400, 'Elegí el curso.');
      return q(
        `select distinct ${CAMPOS} from inscripciones i join usuarios u on u.id = i.usuario_id
          where i.curso_id = $1 and i.estado = 'activa' and ${base}`,
        [cursoId],
      );
    case 'pendientes':
      // Empezaron a pagar y no terminaron, ni se inscribieron después por otro medio.
      return q(
        `select distinct ${CAMPOS} from pagos p join usuarios u on u.id = p.usuario_id
          where p.estado = 'pendiente' and ($1::uuid is null or p.curso_id = $1) and ${base} ${novedades}
            and not exists (select 1 from inscripciones i where i.usuario_id = u.id and i.curso_id = p.curso_id and i.estado = 'activa')`,
        [cursoId],
      );
    case 'alumnos':
      return q(
        `select distinct ${CAMPOS} from inscripciones i join usuarios u on u.id = i.usuario_id
          where i.estado = 'activa' and ${base} ${novedades}`,
      );
    case 'registrados':
      return q(`select ${CAMPOS} from usuarios u where ${base} ${novedades} order by u.nombre`);
    case 'sin_inscribir':
      // Tienen cuenta y no están inscriptos en ese curso (hayan empezado a pagar o no).
      if (!cursoId) throw new ErrorHttp(400, 'Elegí el curso.');
      return q(
        `select ${CAMPOS} from usuarios u
          where ${base} ${novedades} and u.rol <> 'admin'
            and not exists (select 1 from inscripciones i where i.usuario_id = u.id and i.curso_id = $1 and i.estado = 'activa')
          order by u.nombre`,
        [cursoId],
      );
    case 'persona':
      // Mensaje a una persona elegida a mano: le llega aunque haya pedido no recibir novedades (el panel lo avisa).
      if (!usuarioId) throw new ErrorHttp(400, 'Elegí a la persona.');
      return q(`select ${CAMPOS} from usuarios u where u.id = $1 and ${base}`, [usuarioId]);
  }
}

const esquemaPublico = z.object({
  publico: z.enum(PUBLICOS),
  curso_id: z.string().regex(UUID).nullable().optional(),
  usuario_id: z.string().regex(UUID).nullable().optional(),
});

// La lista completa, para revisarla y sacar a quien no corresponda antes de enviar.
ruta('GET', '/api/admin/mailing/destinatarios', admin, async (c: CtxUsuario) => {
  const p = c.url.searchParams;
  const d = esquemaPublico.parse({ publico: p.get('publico'), curso_id: p.get('curso_id') || null, usuario_id: p.get('usuario_id') || null });
  const lista = await destinatarios(d.publico, d.curso_id ?? null, d.usuario_id ?? null);
  return {
    total: lista.length,
    personas: lista.slice(0, 3000).map(({ token_baja: _t, ...x }) => x),
  };
});

ruta('GET', '/api/admin/mailing', admin, async () => ({
  mailings: await q(
    `select m.id, m.publico, m.asunto, m.texto, m.total, m.enviados, m.terminado, m.excluidos, m.created_at, c.titulo as curso,
            nullif(trim(coalesce(u.nombre, '') || ' ' || coalesce(u.apellido, '')), '') as persona
       from mailings m left join cursos c on c.id = m.curso_id left join usuarios u on u.id = m.usuario_id
      order by m.created_at desc limit 30`,
  ),
}));

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

ruta('POST', '/api/admin/mailing', { ...admin, limite: { max: 20, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  const d = esquemaPublico.extend({
    asunto: z.string().trim().min(3, 'Escribí el asunto.').max(160),
    texto: z.string().trim().min(10, 'Escribí el mensaje.').max(8000),
    prueba: z.boolean().default(false),
    excluir: z.array(z.string().regex(UUID)).max(5000).default([]),
  }).parse(c.body);
  if (esCuentaDemo(c.usuario.email)) throw new ErrorHttp(403, 'La cuenta de prueba no puede mandar correos.');
  const cursoId = d.curso_id ?? null;
  const curso = cursoId ? await q1('select id, slug, titulo from cursos where id = $1', [cursoId]) : null;
  if (cursoId && !curso) throw new ErrorHttp(404, 'Ese curso no existe.');
  // Con un curso elegido, el botón lleva al aula (inscriptos) o a la página del curso (el resto).
  const yaInscripto = curso && d.publico === 'persona' && d.usuario_id
    ? !!(await q1(`select 1 from inscripciones where usuario_id = $1 and curso_id = $2 and estado = 'activa'`, [d.usuario_id, curso.id]))
    : false;
  const boton = curso
    ? d.publico === 'curso' || yaInscripto
      ? { etiqueta: 'Ir al aula', enlace: `${config.appUrl}/aprender/${curso.slug}` }
      : { etiqueta: d.publico === 'pendientes' ? 'Completar mi inscripción' : 'Ver el curso', enlace: `${config.appUrl}/cursos/${curso.slug}` }
    : null;
  const conBaja = d.publico !== 'curso' && d.publico !== 'persona';

  if (d.prueba) {
    const yo = await q1('select token_baja from usuarios where id = $1', [c.usuario.id]);
    await correoMailing(c.usuario.email, c.usuario.nombre, d.asunto, d.texto, boton, conBaja ? yo.token_baja : null);
    return { prueba: true, total: 1 };
  }

  const todos = await destinatarios(d.publico, cursoId, d.usuario_id ?? null);
  const fuera = new Set(d.excluir);
  const lista = todos.filter((p) => !fuera.has(p.id));
  if (!lista.length) throw new ErrorHttp(400, todos.length ? 'Sacaste a todos de la lista.' : 'Ese público no tiene a nadie todavía.');
  const m = await q1(
    `insert into mailings (publico, curso_id, usuario_id, asunto, texto, total, excluidos, autor_id) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [d.publico, cursoId, d.publico === 'persona' ? d.usuario_id : null, d.asunto, d.texto, lista.length, todos.length - lista.length, c.usuario.id],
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

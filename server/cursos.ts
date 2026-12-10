// Catálogo, inscripción a cursos gratuitos, aula (clases y avance) y examen final.

import { z } from 'zod';
import { ruta, ErrorHttp, type Ctx, type CtxUsuario } from './http';
import { q, q1 } from './db';
import { emitirSiCorresponde, CUMPLIDO_SQL } from './certificados';
import { correoInscripcion } from './correo';
import { config } from './config';
import { hastaNivelacion } from './nivelacion';
import { PRECIO_ARS, PRECIO_LISTA, DESCUENTO_HASTA } from './precios';

const CAMPOS_PUBLICOS = `c.id, c.slug, c.titulo, c.descripcion_corta, c.portada_url, c.docente, c.nivel, c.horas,
  c.es_gratis, c.precio_usd_centavos, ${PRECIO_ARS('c')} as precio_ars_centavos, ${PRECIO_LISTA('c')} as precio_lista_ars_centavos,
  ${DESCUENTO_HASTA('c')} as descuento_hasta, c.cuotas_sin_interes, c.requiere_examen, c.nota_minima,
  c.modalidad, c.fechas_texto, c.fecha_inicio, c.cupo, c.destacado, c.para_quien, c.estado = 'proximamente' as proximamente,
  (c.cupo is not null and (select count(*) from inscripciones ic where ic.curso_id = c.id and ic.estado = 'activa') >= c.cupo) as cupo_completo,
  (case when c.cupo is null then null else greatest(c.cupo - (select count(*)::int from inscripciones il where il.curso_id = c.id and il.estado = 'activa'), 0) end) as lugares_libres`;

/** El cupo es real: con los lugares ocupados no se aceptan más inscripciones ni pagos. */
export async function controlarCupo(cursoId: string) {
  const r = await q1(
    `select c.cupo, (select count(*)::int from inscripciones where curso_id = c.id and estado = 'activa') as ocupados from cursos c where c.id = $1`,
    [cursoId],
  );
  if (r?.cupo && r.ocupados >= r.cupo) throw new ErrorHttp(409, 'Se completó el cupo de este curso. Escribinos para quedar en lista de espera.', 'cupo_completo');
}

// En vivo, las clases son los encuentros; lo que se carga dentro de cada uno es material complementario.
const RESUMEN_CLASES = `(case when c.modalidad = 'en_vivo' then (select count(*)::int from modulos where curso_id = c.id)
        else (select count(*)::int from clases where curso_id = c.id) end) as total_clases,
  (select count(*)::int from clases where curso_id = c.id) as total_materiales,
  (select coalesce(sum(duracion_min), 0)::int from clases where curso_id = c.id) as minutos,
  exists (select 1 from clases cl join archivos v on v.id = cl.video_id and v.estado = 'listo'
           where cl.curso_id = c.id and cl.vista_previa) as tiene_muestra`;

ruta('GET', '/api/cursos', {}, async (c: Ctx) => ({
  cursos: await q(
    `select ${CAMPOS_PUBLICOS}, ${RESUMEN_CLASES},
            exists (select 1 from inscripciones i where i.curso_id = c.id and i.usuario_id = $1 and i.estado = 'activa') as inscripto
       from cursos c where c.estado in ('publicado', 'proximamente')
      order by (c.estado = 'proximamente'), c.created_at desc`,
    [c.usuario?.id ?? null],
  ),
}));

/** Temario sin videos ni material: es lo que ve cualquiera antes de inscribirse. */
async function temario(cursoId: string) {
  const modulos = await q('select id, titulo from modulos where curso_id = $1 order by orden, titulo', [cursoId]);
  // Las clases de muestra traen su video: se ven sin cuenta, para conocer el curso antes de comprarlo.
  const clases = await q(
    `select cl.id, cl.modulo_id, cl.titulo, cl.duracion_min, cl.vista_previa and v.id is not null as vista_previa,
            case when cl.vista_previa then v.id end as video_id, coalesce(cl.vista_previa and v.subtitulos, false) as subtitulos
       from clases cl left join archivos v on v.id = cl.video_id and v.estado = 'listo'
      where cl.curso_id = $1 order by cl.orden, cl.titulo`,
    [cursoId],
  );
  return modulos.map((m) => ({ ...m, clases: clases.filter((cl) => cl.modulo_id === m.id).map(({ modulo_id: _m, ...cl }) => cl) }));
}

ruta('GET', '/api/cursos/:slug', {}, async (c: Ctx) => {
  const esAdmin = c.usuario?.rol === 'admin';
  const curso = await q1(
    `select ${CAMPOS_PUBLICOS}, c.descripcion, c.estado, ${RESUMEN_CLASES},
            (select coalesce(round(sum(extract(epoch from (m.fin - m.inicio))) / 3600.0, 1), 0)::float from modulos m
              where m.curso_id = c.id and m.inicio is not null and m.fin > m.inicio) as horas_vivo,
            exists (select 1 from inscripciones i where i.curso_id = c.id and i.usuario_id = $2 and i.estado = 'activa') as inscripto
       from cursos c where c.slug = $1`,
    [c.params.slug, c.usuario?.id ?? null],
  );
  // Un curso «próximamente» también se abre: sin inscripción ni pago, para conocerlo y ver su clase de muestra.
  if (!curso || (curso.estado === 'borrador' && !esAdmin)) throw new ErrorHttp(404, 'Ese curso no existe.');
  return { curso: { ...curso, modulos: await temario(curso.id) } };
});

ruta('POST', '/api/cursos/:slug/inscribirme', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  const curso = await q1(`select id, titulo, slug, es_gratis from cursos where slug = $1 and estado = 'publicado'`, [c.params.slug]);
  if (!curso) throw new ErrorHttp(404, 'Ese curso no existe.');
  if (!curso.es_gratis) throw new ErrorHttp(402, 'Este curso es pago.');
  if (!(await q1(`select 1 from inscripciones where usuario_id = $1 and curso_id = $2`, [c.usuario.id, curso.id]))) await controlarCupo(curso.id);
  const nueva = await q1(
    `insert into inscripciones (usuario_id, curso_id, origen) values ($1, $2, 'gratis')
     on conflict (usuario_id, curso_id) do nothing returning id`,
    [c.usuario.id, curso.id],
  );
  if (nueva) correoInscripcion(c.usuario.email, c.usuario.nombre, curso.titulo, curso.slug).catch(() => {});
  else {
    // Ya existía. Si la revocó un administrador, no se reactiva sola.
    const i = await q1('select estado from inscripciones where usuario_id = $1 and curso_id = $2', [c.usuario.id, curso.id]);
    if (i?.estado !== 'activa') throw new ErrorHttp(403, 'Tu acceso a este curso fue dado de baja. Escribinos para revisarlo.');
  }
});

ruta('GET', '/api/mis-cursos', { acceso: 'usuario' }, async (c: CtxUsuario) => ({
  cursos: await q(
    `select ${CAMPOS_PUBLICOS}, ${RESUMEN_CLASES},
            (select count(*)::int from progreso p join clases cl on cl.id = p.clase_id
              where p.usuario_id = i.usuario_id and cl.curso_id = c.id) as clases_vistas,
            (select codigo from certificados ce where ce.usuario_id = i.usuario_id and ce.curso_id = c.id and ce.revocado_at is null) as certificado,
            (select count(*)::int from modulos m where m.curso_id = c.id) as encuentros,
            (select count(*)::int from modulos m where m.curso_id = c.id and ${CUMPLIDO_SQL('m', 'i.usuario_id')}) as encuentros_cumplidos,
            (select json_build_object('clase_id', cl.id, 'titulo', cl.titulo, 'segundos', po.segundos, 'duracion', po.duracion)
               from posiciones po join clases cl on cl.id = po.clase_id
              where po.usuario_id = i.usuario_id and cl.curso_id = c.id order by po.updated_at desc limit 1) as seguir
       from inscripciones i join cursos c on c.id = i.curso_id
      where i.usuario_id = $1 and i.estado = 'activa' order by i.created_at desc`,
    [c.usuario.id],
  ),
}));

/** El curso si el usuario puede cursarlo (inscripción activa, o administrador para revisar). */
export async function cursoParaCursar(c: CtxUsuario, slug: string) {
  const curso = await q1(
    `select c.*, exists (select 1 from inscripciones i where i.curso_id = c.id and i.usuario_id = $2 and i.estado = 'activa') as inscripto
       from cursos c where c.slug = $1`,
    [slug, c.usuario.id],
  );
  if (!curso) throw new ErrorHttp(404, 'Ese curso no existe.');
  if (c.usuario.rol === 'admin') return curso;
  if (curso.estado !== 'publicado') throw new ErrorHttp(404, 'Ese curso no existe.');
  if (!curso.inscripto) throw new ErrorHttp(403, 'No estás inscripto en este curso.', 'sin_inscripcion');
  return curso;
}

async function estadoExamen(usuarioId: string, curso: any) {
  if (!curso.requiere_examen) return null;
  const r = await q1(
    `select count(*) filter (where entregado_at is not null)::int as intentos,
            max(nota) as mejor_nota, coalesce(bool_or(aprobado), false) as aprobado
       from intentos_examen where usuario_id = $1 and curso_id = $2`,
    [usuarioId, curso.id],
  );
  return { ...r, nota_minima: curso.nota_minima };
}

// El aula: acá recién se entregan los videos, el material y los resúmenes.
ruta('GET', '/api/aprender/:slug', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  const curso = await cursoParaCursar(c, c.params.slug);
  const modulos = await q('select id, titulo, disponible_desde, inicio, fin, temas from modulos where curso_id = $1 order by orden, titulo', [curso.id]);
  const clases = await q(
    `select cl.id, cl.modulo_id, cl.titulo, cl.youtube_id, cl.video_id, cl.duracion_min, cl.material, cl.resumen, cl.capitulos, cl.vista_previa,
            (p.clase_id is not null) as completada,
            coalesce(v.subtitulos, false) as subtitulos, coalesce(v.liviano, false) as liviano,
            po.segundos as posicion, po.duracion as posicion_duracion,
            (select count(*)::int from preguntas_clase pc where pc.clase_id = cl.id and not pc.oculta) as preguntas,
            coalesce((select json_agg(json_build_object('id', a.id, 'nombre', a.nombre, 'bytes', a.bytes) order by a.created_at)
                        from archivos a where a.clase_id = cl.id and a.tipo = 'adjunto' and a.estado = 'listo'), '[]') as adjuntos
       from clases cl left join progreso p on p.clase_id = cl.id and p.usuario_id = $2
            left join archivos v on v.id = cl.video_id
            left join posiciones po on po.clase_id = cl.id and po.usuario_id = $2
      where cl.curso_id = $1 order by cl.orden, cl.titulo`,
    [curso.id, c.usuario.id],
  );
  const certificado = await q1(
    'select codigo from certificados where usuario_id = $1 and curso_id = $2 and revocado_at is null',
    [c.usuario.id, curso.id],
  );
  return {
    curso: {
      id: curso.id, slug: curso.slug, titulo: curso.titulo, docente: curso.docente,
      modalidad: curso.modalidad, fechas_texto: curso.fechas_texto, enlace_vivo: curso.enlace_vivo,
      requiere_examen: curso.requiere_examen, nota_minima: curso.nota_minima,
      modulos: modulos.map((m) => {
        // Un módulo con fecha de habilitación futura se muestra, pero sin contenido (salvo para administración).
        const bloqueado = !!m.disponible_desde && new Date(m.disponible_desde) > new Date() && c.usuario.rol !== 'admin';
        return {
          ...m,
          bloqueado,
          clases: clases.filter((cl) => cl.modulo_id === m.id).map(({ modulo_id: _m, ...cl }) => (bloqueado
            ? { ...cl, youtube_id: null, video_id: null, material: '', resumen: '', capitulos: [], adjuntos: [], subtitulos: false, liviano: false }
            : cl)),
        };
      }),
    },
    examen: await estadoExamen(c.usuario.id, curso),
    certificado: certificado?.codigo ?? null,
    // En vivo: a qué encuentros asistió (o vio su grabación) y cómo le fue en la nivelación.
    asistencias: curso.modalidad === 'en_vivo'
      ? (await q('select modulo_id from asistencias where usuario_id = $1 and curso_id = $2', [c.usuario.id, curso.id])).map((a) => a.modulo_id)
      : [],
    nivelacion: await estadoNivelacion(c.usuario.id, curso.id),
  };
});

async function estadoNivelacion(usuarioId: string, cursoId: string) {
  const r = await q1(
    `select (select count(*)::int from nivelacion_preguntas where curso_id = $2 and activa) as preguntas,
            exists (select 1 from nivelaciones where usuario_id = $1 and curso_id = $2) as respondido`,
    [usuarioId, cursoId],
  );
  return r && r.preguntas > 0 ? { preguntas: r.preguntas as number, respondido: r.respondido as boolean, hasta: await hastaNivelacion(cursoId) } : null;
}

ruta('POST', '/api/clases/:id/completar', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  const { completada } = z.object({ completada: z.boolean() }).parse(c.body);
  if (!/^[0-9a-f-]{36}$/.test(c.params.id)) throw new ErrorHttp(404, 'Esa clase no existe.');
  const clase = await q1(
    `select cl.id, cl.curso_id from clases cl
       join inscripciones i on i.curso_id = cl.curso_id and i.usuario_id = $2 and i.estado = 'activa'
      where cl.id = $1`,
    [c.params.id, c.usuario.id],
  );
  if (!clase) throw new ErrorHttp(403, 'No estás inscripto en este curso.');
  if (completada) {
    await q('insert into progreso (usuario_id, clase_id) values ($1, $2) on conflict do nothing', [c.usuario.id, clase.id]);
  } else {
    // Con el certificado ya emitido el avance queda fijo.
    if (await q1('select 1 from certificados where usuario_id = $1 and curso_id = $2', [c.usuario.id, clase.curso_id])) {
      throw new ErrorHttp(409, 'El curso ya está certificado.');
    }
    await q('delete from progreso where usuario_id = $1 and clase_id = $2', [c.usuario.id, clase.id]);
  }
  return { certificado: completada ? await emitirSiCorresponde(c.usuario.id, clase.curso_id) : null };
});

// ---------------------------------------------------------------------------
// Examen final
// ---------------------------------------------------------------------------

const MAX_INTENTOS_DIA = 3;

ruta('POST', '/api/aprender/:slug/examen/iniciar', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  const curso = await cursoParaCursar(c, c.params.slug);
  if (!curso.requiere_examen) throw new ErrorHttp(400, 'Este curso no tiene examen.');

  const avance = await q1(
    `select (select count(*)::int from clases where curso_id = $1) as total,
            (select count(*)::int from progreso p join clases cl on cl.id = p.clase_id
              where p.usuario_id = $2 and cl.curso_id = $1) as vistas`,
    [curso.id, c.usuario.id],
  );
  if (avance.vistas < avance.total) throw new ErrorHttp(403, 'Para rendir el examen primero completá todas las clases.');

  const recientes = await q1(
    `select count(*)::int as n from intentos_examen
      where usuario_id = $1 and curso_id = $2 and created_at > now() - interval '24 hours'`,
    [c.usuario.id, curso.id],
  );
  if (recientes.n >= MAX_INTENTOS_DIA) {
    throw new ErrorHttp(429, `Ya usaste los ${MAX_INTENTOS_DIA} intentos de hoy. Repasá el material y volvé a intentarlo mañana.`);
  }

  const preguntas = await q(
    `select id, enunciado, opciones from preguntas where curso_id = $1 and activa order by random() limit $2`,
    [curso.id, curso.preguntas_por_examen],
  );
  if (preguntas.length === 0) throw new ErrorHttp(503, 'El examen todavía no está disponible.');

  const intento = await q1(
    `insert into intentos_examen (usuario_id, curso_id, pregunta_ids) values ($1, $2, $3) returning id`,
    [c.usuario.id, curso.id, JSON.stringify(preguntas.map((p) => p.id))],
  );
  return { intento_id: intento.id, nota_minima: curso.nota_minima, preguntas };
});

ruta('POST', '/api/examen/:intento/entregar', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  const { respuestas } = z.object({ respuestas: z.record(z.string(), z.number().int().min(0).max(20)) }).parse(c.body);
  if (!/^[0-9a-f-]{36}$/.test(c.params.intento)) throw new ErrorHttp(404, 'Ese examen no existe.');
  const intento = await q1(
    `select i.*, cu.nota_minima from intentos_examen i join cursos cu on cu.id = i.curso_id
      where i.id = $1 and i.usuario_id = $2`,
    [c.params.intento, c.usuario.id],
  );
  if (!intento) throw new ErrorHttp(404, 'Ese examen no existe.');
  if (intento.entregado_at) throw new ErrorHttp(409, 'Este examen ya fue entregado.');
  if (Date.now() - new Date(intento.created_at).getTime() > 3 * 3600_000) {
    throw new ErrorHttp(410, 'Este examen venció. Iniciá uno nuevo.');
  }

  const ids: string[] = intento.pregunta_ids;
  const preguntas = await q('select id, correcta, explicacion from preguntas where id = any($1::uuid[])', [ids]);
  const porId = new Map(preguntas.map((p) => [p.id, p]));
  // Una pregunta borrada mientras rendía no cuenta ni a favor ni en contra.
  const vigentes = ids.filter((id) => porId.has(id));
  const aciertos = vigentes.filter((id) => respuestas[id] === porId.get(id).correcta).length;
  const nota = vigentes.length ? Math.round((aciertos / vigentes.length) * 100) : 0;
  const aprobado = nota >= intento.nota_minima;

  // La condición «entregado_at is null» evita que dos entregas simultáneas cuenten doble.
  const guardado = await q1(
    `update intentos_examen set respuestas = $2, nota = $3, aprobado = $4, entregado_at = now()
      where id = $1 and entregado_at is null returning id`,
    [intento.id, JSON.stringify(respuestas), nota, aprobado],
  );
  if (!guardado) throw new ErrorHttp(409, 'Este examen ya fue entregado.');

  return {
    nota,
    aprobado,
    nota_minima: intento.nota_minima,
    aciertos,
    total: vigentes.length,
    // Qué acertó se muestra siempre; la respuesta correcta y su explicación, solo si aprobó.
    detalle: vigentes.map((id) => ({
      pregunta_id: id,
      acertada: respuestas[id] === porId.get(id).correcta,
      ...(aprobado ? { correcta: porId.get(id).correcta, explicacion: porId.get(id).explicacion } : {}),
    })),
    certificado: aprobado ? await emitirSiCorresponde(c.usuario.id, intento.curso_id) : null,
  };
});

// Imágenes subidas desde el panel (portadas). Públicas: se ven en el catálogo.
ruta('GET', '/api/imagenes/:id', {}, async (c: any) => {
  const imagenId = c.params.id;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(imagenId)) throw new ErrorHttp(404, 'No existe.');
  const img = await q1('select tipo, datos from imagenes where id = $1', [imagenId]);
  if (!img) throw new ErrorHttp(404, 'No existe.');
  c.res.statusCode = 200;
  c.res.setHeader('Content-Type', img.tipo);
  c.res.setHeader('Content-Length', img.datos.length);
  // El id es al azar y una imagen nunca cambia: se puede guardar un año.
  c.res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  c.res.setHeader('X-Content-Type-Options', 'nosniff');
  c.res.end(img.datos);
});

// Mapa del sitio para los buscadores: la portada, los cursos visibles y las páginas legales.
ruta('GET', '/api/sitemap.xml', {}, async (c: Ctx) => {
  const cursos = await q(`select slug, updated_at as fecha from cursos where estado in ('publicado', 'proximamente') order by created_at`);
  const urls = [
    { loc: '/', fecha: null },
    ...cursos.map((cu: any) => ({ loc: `/cursos/${cu.slug}`, fecha: cu.fecha })),
    { loc: '/terminos', fecha: null }, { loc: '/privacidad', fecha: null }, { loc: '/arrepentimiento', fecha: null },
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${config.appUrl}${u.loc}</loc>${u.fecha ? `<lastmod>${new Date(u.fecha).toISOString().slice(0, 10)}</lastmod>` : ''}</url>`)
    .join('\n')}\n</urlset>\n`;
  c.res.statusCode = 200;
  c.res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  c.res.setHeader('Cache-Control', 'public, max-age=3600');
  c.res.end(xml);
});

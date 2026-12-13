// Panel de administración: cursos, temario, examen, alumnos, pagos y certificados.

import { z } from 'zod';
import { ruta, ErrorHttp, type CtxUsuario } from './http';
import { q, q1, transaccion } from './db';
import { emitirSiCorresponde, CUMPLIDO_SQL } from './certificados';
import { correoEnlaceVivo, correoInscripcion } from './correo';
import { esCuentaDemo } from './auth';
import { archivoPublico, borrarArchivos } from './archivos';

const admin = { acceso: 'admin' as const };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = (valor: string) => { if (!UUID.test(valor)) throw new ErrorHttp(404, 'No existe.'); return valor; };

function aSlug(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

/** Acepta el enlace de YouTube en cualquiera de sus formas o el id suelto; devuelve el id. */
function idYoutube(valor: string | null | undefined): string | null {
  const v = (valor || '').trim();
  if (!v) return null;
  if (/^[\w-]{11}$/.test(v)) return v;
  const m = v.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/);
  if (!m) throw new ErrorHttp(400, 'No reconozco ese enlace de YouTube. Pegá el enlace del video tal como lo da YouTube.');
  return m[1];
}

// ---------------------------------------------------------------------------
// Tablero
// ---------------------------------------------------------------------------

ruta('GET', '/api/admin/resumen', admin, async () => {
  const totales = await q1(
    `select (select count(*)::int from usuarios where rol = 'alumno') as alumnos,
            (select count(*)::int from inscripciones where estado = 'activa') as inscripciones,
            (select count(*)::int from certificados where revocado_at is null) as certificados,
            (select count(*)::int from cursos where estado = 'publicado') as cursos_publicados,
            (select coalesce(sum(monto_centavos), 0)::int from pagos where estado = 'aprobado' and moneda = 'USD' and proveedor <> 'simulado') as cobrado_usd,
            (select coalesce(sum(monto_centavos), 0)::bigint from pagos where estado = 'aprobado' and moneda = 'ARS' and proveedor <> 'simulado') as cobrado_ars,
            (select coalesce(sum(costo_usd), 0)::float from ia_uso where created_at > now() - interval '30 days') as ia_costo_30d`,
  );
  return { totales: { ...totales, cobrado_ars: Number(totales.cobrado_ars) } };
});

// ---------------------------------------------------------------------------
// Cursos
// ---------------------------------------------------------------------------

ruta('GET', '/api/admin/cursos', admin, async () => ({
  cursos: await q(
    // En vivo, las clases son los encuentros; lo que se carga dentro de cada uno es material complementario.
    `select c.*, case when c.modalidad = 'en_vivo' then (select count(*)::int from modulos where curso_id = c.id)
                      else (select count(*)::int from clases where curso_id = c.id) end as total_clases,
            (select count(*)::int from clases where curso_id = c.id) as total_materiales,
            (select count(*)::int from inscripciones where curso_id = c.id and estado = 'activa') as inscriptos,
            (select count(*)::int from preguntas where curso_id = c.id and activa) as total_preguntas
       from cursos c order by c.created_at desc`,
  ),
}));

ruta('POST', '/api/admin/cursos', admin, async (c: CtxUsuario) => {
  const { titulo } = z.object({ titulo: z.string().trim().min(3, 'Poné un título.').max(160) }).parse(c.body);
  const base = aSlug(titulo) || 'curso';
  let slug = base;
  for (let n = 2; await q1('select 1 from cursos where slug = $1', [slug]); n++) slug = `${base}-${n}`;
  const curso = await q1('insert into cursos (slug, titulo) values ($1, $2) returning id', [slug, titulo]);
  await q(`insert into modulos (curso_id, titulo, orden) values ($1, 'Módulo 1', 0)`, [curso.id]);
  return { id: curso.id };
});

ruta('GET', '/api/admin/cursos/:id', admin, async (c: CtxUsuario) => {
  const curso = await q1('select * from cursos where id = $1', [id(c.params.id)]);
  if (!curso) throw new ErrorHttp(404, 'Ese curso no existe.');
  const modulos = await q('select id, titulo, orden, disponible_desde, inicio, fin, temas, codigo_vivo, vivo_abierto from modulos where curso_id = $1 order by orden, titulo', [curso.id]);
  const clases = await q('select * from clases where curso_id = $1 order by orden, titulo', [curso.id]);
  const preguntas = await q('select id, enunciado, opciones, correcta, explicacion, activa from preguntas where curso_id = $1 order by created_at, id', [curso.id]);
  const archivos = (await q('select * from archivos where curso_id = $1 order by created_at', [curso.id])).map(archivoPublico);
  const conArchivos = (cl: any) => ({
    ...cl,
    video: archivos.find((a) => a.id === cl.video_id) ?? null,
    // Un video nuevo que todavía se sube o se procesa (reemplaza al actual cuando termina).
    video_pendiente: archivos.filter((a) => a.clase_id === cl.id && a.tipo === 'video' && a.id !== cl.video_id && a.estado !== 'listo').at(-1) ?? null,
    adjuntos: archivos.filter((a) => a.clase_id === cl.id && a.tipo === 'adjunto'),
  });
  return { curso: { ...curso, modulos: modulos.map((m) => ({ ...m, clases: clases.filter((cl) => cl.modulo_id === m.id).map(conArchivos) })), preguntas } };
});

const esquemaCurso = z.object({
  titulo: z.string().trim().min(3).max(160),
  slug: z.string().trim().min(3).max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'La dirección solo admite minúsculas, números y guiones.'),
  descripcion_corta: z.string().trim().max(240),
  descripcion: z.string().max(20_000),
  portada_url: z.union([
    z.string().trim().regex(/^\/api\/imagenes\/[0-9a-f-]{36}$/),
    z.string().trim().url('La portada tiene que ser un enlace https.').startsWith('https://', 'La portada tiene que ser un enlace https.').max(500),
  ]).nullable().or(z.literal('').transform(() => null)),
  docente: z.string().trim().min(2).max(120),
  nivel: z.string().trim().min(2).max(40),
  horas: z.number().int().min(0).max(2000),
  estado: z.enum(['borrador', 'publicado', 'proximamente']),
  es_gratis: z.boolean(),
  precio_usd_centavos: z.number().int().min(0).max(100_000_00),
  precio_ars_centavos: z.number().int().min(0).max(2_000_000_000),
  requiere_examen: z.boolean(),
  nota_minima: z.number().int().min(1).max(100),
  preguntas_por_examen: z.number().int().min(1).max(100),
  // Opcionales: quien no los manda no los toca.
  modalidad: z.enum(['grabado', 'en_vivo']).optional(),
  fechas_texto: z.string().trim().max(160).optional(),
  fecha_inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha de inicio no es válida.').nullable().or(z.literal('').transform(() => null)).optional(),
  enlace_vivo: z.string().trim().url('El enlace de Zoom no es válido.').startsWith('https://', 'El enlace de Zoom tiene que empezar con https://').max(500).nullable().or(z.literal('').transform(() => null)).optional(),
  cupo: z.number().int().min(1).max(100_000).nullable().optional(),
  destacado: z.boolean().optional(),
  para_quien: z.string().trim().max(1200).optional(),
  // Precio «antes» (tachado) y cuotas sin interés: solo se muestran; se cobra precio_ars_centavos.
  precio_lista_ars_centavos: z.number().int().min(0).max(2_000_000_000).optional(),
  cuotas_sin_interes: z.union([z.literal(0), z.literal(3), z.literal(6), z.literal(9), z.literal(12)]).optional(),
});

ruta('PATCH', '/api/admin/cursos/:id', admin, async (c: CtxUsuario) => {
  const d = esquemaCurso.parse(c.body);
  const cursoId = id(c.params.id);
  if (d.precio_lista_ars_centavos && d.precio_lista_ars_centavos <= d.precio_ars_centavos) {
    throw new ErrorHttp(400, 'El precio de antes tiene que ser mayor que el precio en pesos (o 0 para no mostrar descuento).');
  }
  if (await q1('select 1 from cursos where slug = $1 and id <> $2', [d.slug, cursoId])) throw new ErrorHttp(409, 'Ya hay otro curso con esa dirección.');

  if (d.estado === 'publicado') {
    const actual = await q1('select modalidad, fechas_texto from cursos where id = $1', [cursoId]);
    const modalidad = d.modalidad ?? actual?.modalidad;
    const fechas = d.fechas_texto ?? actual?.fechas_texto;
    const n = await q1(
      `select (select count(*)::int from clases where curso_id = $1) as clases,
              (select count(*)::int from clases where curso_id = $1 and youtube_id is null and video_id is null) as sin_video,
              (select count(*)::int from preguntas where curso_id = $1 and activa) as preguntas`,
      [cursoId],
    );
    if (n.clases === 0) throw new ErrorHttp(400, 'Para publicar, el curso necesita al menos una clase.');
    if (modalidad === 'en_vivo' && !fechas) throw new ErrorHttp(400, 'Para publicar un curso en vivo, completá cuándo es (por ejemplo, «17 y 18 de diciembre»).');
    // En vivo, las clases se dictan por Zoom: la grabación se carga después.
    if (modalidad !== 'en_vivo' && n.sin_video > 0) throw new ErrorHttp(400, `Para publicar, todas las clases necesitan su video (faltan ${n.sin_video}).`);
    if (!d.es_gratis && !d.precio_usd_centavos && !d.precio_ars_centavos) throw new ErrorHttp(400, 'Un curso pago necesita precio en dólares, en pesos o en ambos.');
    if (d.requiere_examen && n.preguntas < d.preguntas_por_examen) {
      throw new ErrorHttp(400, `El examen toma ${d.preguntas_por_examen} preguntas y hay ${n.preguntas} activas. Cargá más o bajá la cantidad.`);
    }
  }
  const campos = (Object.keys(d) as Array<keyof typeof d>).filter((k) => d[k] !== undefined);
  await q(
    `update cursos set ${campos.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now() where id = $1`,
    [cursoId, ...campos.map((k) => d[k])],
  );
});

ruta('DELETE', '/api/admin/cursos/:id', admin, async (c: CtxUsuario) => {
  const cursoId = id(c.params.id);
  const uso = await q1(
    `select (select count(*)::int from inscripciones where curso_id = $1) + (select count(*)::int from pagos where curso_id = $1)
          + (select count(*)::int from certificados where curso_id = $1) as n`,
    [cursoId],
  );
  if (uso.n > 0) throw new ErrorHttp(409, 'Este curso ya tiene alumnos, pagos o certificados: no se puede borrar. Pasalo a borrador para ocultarlo.');
  const archivos = await q('select id from archivos where curso_id = $1', [cursoId]);
  await q('update clases set video_id = null where curso_id = $1', [cursoId]);
  await q('delete from cursos where id = $1', [cursoId]);
  for (const a of archivos) await borrarArchivos(a.id);
});

// ---------------------------------------------------------------------------
// Temario
// ---------------------------------------------------------------------------

ruta('POST', '/api/admin/cursos/:id/modulos', admin, async (c: CtxUsuario) => {
  const { titulo } = z.object({ titulo: z.string().trim().min(1).max(160) }).parse(c.body);
  return q1(
    `insert into modulos (curso_id, titulo, orden) values ($1, $2, (select coalesce(max(orden), -1) + 1 from modulos where curso_id = $1)) returning id`,
    [id(c.params.id), titulo],
  );
});

ruta('PATCH', '/api/admin/modulos/:id', admin, async (c: CtxUsuario) => {
  const d = z.object({
    titulo: z.string().trim().min(1).max(160).optional(),
    // Desde cuándo lo ven los alumnos (null: siempre). Fecha ISO.
    disponible_desde: z.string().datetime({ offset: true }).nullable().optional(),
    // Cursos en vivo: cuándo es el encuentro y qué se va a ver (un tema por línea).
    inicio: z.string().datetime({ offset: true }).nullable().optional(),
    fin: z.string().datetime({ offset: true }).nullable().optional(),
    temas: z.string().max(4000).optional(),
  }).parse(c.body);
  if (d.inicio && d.fin && new Date(d.fin) <= new Date(d.inicio)) throw new ErrorHttp(400, 'La hora de fin tiene que ser después de la de inicio.');
  if (d.titulo !== undefined) await q('update modulos set titulo = $2 where id = $1', [id(c.params.id), d.titulo]);
  if (d.disponible_desde !== undefined) await q('update modulos set disponible_desde = $2 where id = $1', [id(c.params.id), d.disponible_desde]);
  if (d.inicio !== undefined) await q('update modulos set inicio = $2 where id = $1', [id(c.params.id), d.inicio]);
  if (d.fin !== undefined) await q('update modulos set fin = $2 where id = $1', [id(c.params.id), d.fin]);
  if (d.temas !== undefined) await q('update modulos set temas = $2 where id = $1', [id(c.params.id), d.temas.trim()]);
});

ruta('DELETE', '/api/admin/modulos/:id', admin, async (c: CtxUsuario) => {
  if (await q1('select 1 from clases where modulo_id = $1', [id(c.params.id)])) throw new ErrorHttp(409, 'Primero mové o borrá las clases de este módulo.');
  await q('delete from modulos where id = $1', [c.params.id]);
});

ruta('POST', '/api/admin/modulos/:id/clases', admin, async (c: CtxUsuario) => {
  const { titulo } = z.object({ titulo: z.string().trim().min(1).max(200) }).parse(c.body);
  const modulo = await q1('select id, curso_id from modulos where id = $1', [id(c.params.id)]);
  if (!modulo) throw new ErrorHttp(404, 'Ese módulo no existe.');
  return q1(
    `insert into clases (curso_id, modulo_id, titulo, orden)
     values ($1, $2, $3, (select coalesce(max(orden), -1) + 1 from clases where modulo_id = $2)) returning id`,
    [modulo.curso_id, modulo.id, titulo],
  );
});

const esquemaClase = z.object({
  titulo: z.string().trim().min(1).max(200),
  youtube: z.string().max(300).nullish(),
  duracion_min: z.number().int().min(0).max(1000),
  material: z.string().max(100_000),
  transcripcion: z.string().max(600_000),
  resumen: z.string().max(20_000),
  vista_previa: z.boolean().optional(),
});

ruta('PATCH', '/api/admin/clases/:id', admin, async (c: CtxUsuario) => {
  const d = esquemaClase.parse(c.body);
  const youtubeId = idYoutube(d.youtube);
  const fila = await q1(
    `update clases set titulo = $2, youtube_id = $3, duracion_min = $4, material = $5, resumen = $7, vista_previa = coalesce($8, vista_previa),
            transcripcion_auto = transcripcion_auto and transcripcion = $6, transcripcion = $6
      where id = $1 returning youtube_id`,
    [id(c.params.id), d.titulo, youtubeId, d.duracion_min, d.material, d.transcripcion, d.resumen, d.vista_previa ?? null],
  );
  if (!fila) throw new ErrorHttp(404, 'Esa clase no existe.');
  return fila;
});

ruta('DELETE', '/api/admin/clases/:id', admin, async (c: CtxUsuario) => {
  // Borrar una clase borra también el avance de los alumnos en ella (cascada) y sus videos y archivos.
  const claseId = id(c.params.id);
  const archivos = await q('select id from archivos where clase_id = $1', [claseId]);
  await q('update clases set video_id = null where id = $1', [claseId]);
  await q('delete from clases where id = $1', [claseId]);
  for (const a of archivos) await borrarArchivos(a.id);
});

// Reordenar: llega el temario completo en el orden nuevo (módulos y clases, que pueden cambiar de módulo).
ruta('PUT', '/api/admin/cursos/:id/orden', admin, async (c: CtxUsuario) => {
  const d = z.object({ modulos: z.array(z.object({ id: z.string().regex(UUID), clases: z.array(z.string().regex(UUID)) })) }).parse(c.body);
  const cursoId = id(c.params.id);
  await transaccion(async (cl) => {
    for (const [i, m] of d.modulos.entries()) {
      await cl.query('update modulos set orden = $3 where id = $1 and curso_id = $2', [m.id, cursoId, i]);
      for (const [j, claseId] of m.clases.entries()) {
        await cl.query(
          `update clases set orden = $4, modulo_id = $3 where id = $1 and curso_id = $2
             and exists (select 1 from modulos where id = $3 and curso_id = $2)`,
          [claseId, cursoId, m.id, j],
        );
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Examen
// ---------------------------------------------------------------------------

const esquemaPregunta = z.object({
  enunciado: z.string().trim().min(5, 'Escribí el enunciado.').max(2000),
  opciones: z.array(z.string().trim().min(1, 'Hay una opción vacía.').max(600)).min(2, 'Hacen falta al menos 2 opciones.').max(6),
  correcta: z.number().int().min(0),
  explicacion: z.string().trim().max(2000).default(''),
  activa: z.boolean().default(true),
}).refine((p) => p.correcta < p.opciones.length, 'Marcá cuál es la opción correcta.');

ruta('POST', '/api/admin/cursos/:id/preguntas', admin, async (c: CtxUsuario) => {
  const { preguntas } = z.object({ preguntas: z.array(esquemaPregunta).min(1).max(50) }).parse(c.body);
  const cursoId = id(c.params.id);
  if (!(await q1('select 1 from cursos where id = $1', [cursoId]))) throw new ErrorHttp(404, 'Ese curso no existe.');
  for (const p of preguntas) {
    await q(
      'insert into preguntas (curso_id, enunciado, opciones, correcta, explicacion, activa) values ($1, $2, $3, $4, $5, $6)',
      [cursoId, p.enunciado, JSON.stringify(p.opciones), p.correcta, p.explicacion, p.activa],
    );
  }
});

ruta('PATCH', '/api/admin/preguntas/:id', admin, async (c: CtxUsuario) => {
  const p = esquemaPregunta.parse(c.body);
  await q(
    'update preguntas set enunciado = $2, opciones = $3, correcta = $4, explicacion = $5, activa = $6 where id = $1',
    [id(c.params.id), p.enunciado, JSON.stringify(p.opciones), p.correcta, p.explicacion, p.activa],
  );
});

ruta('DELETE', '/api/admin/preguntas/:id', admin, async (c: CtxUsuario) => {
  await q('delete from preguntas where id = $1', [id(c.params.id)]);
});

// ---------------------------------------------------------------------------
// Alumnos, pagos y certificados
// ---------------------------------------------------------------------------

ruta('GET', '/api/admin/cursos/:id/alumnos', admin, async (c: CtxUsuario) => ({
  alumnos: await q(
    `select i.id as inscripcion_id, i.estado, i.origen, i.created_at, u.id as usuario_id, u.email, u.nombre, u.apellido, u.pais, u.whatsapp, u.canal,
            (select count(*)::int from progreso p join clases cl on cl.id = p.clase_id where p.usuario_id = u.id and cl.curso_id = i.curso_id) as clases_vistas,
            (select max(nota) from intentos_examen where usuario_id = u.id and curso_id = i.curso_id) as mejor_nota,
            (select codigo from certificados where usuario_id = u.id and curso_id = i.curso_id and revocado_at is null) as certificado
       from inscripciones i join usuarios u on u.id = i.usuario_id
      where i.curso_id = $1 order by i.created_at desc limit 1000`,
    [id(c.params.id)],
  ),
}));

// Alta manual: becas, alumnos que pagaron por transferencia, invitados.
// Con el monto de la transferencia (en pesos) queda anotado el pago: cuenta en los ingresos y en la planilla.
ruta('POST', '/api/admin/cursos/:id/inscribir', admin, async (c: CtxUsuario) => {
  const { email, transferencia_ars } = z.object({
    email: z.string().trim().toLowerCase().email('El email no es válido.'),
    transferencia_ars: z.number().int('El monto va en pesos, sin centavos.').positive('El monto tiene que ser mayor que cero.').max(10_000_000).optional(),
  }).parse(c.body);
  if (transferencia_ars && esCuentaDemo(c.usuario.email)) throw new ErrorHttp(403, 'La cuenta de prueba no puede anotar pagos.');
  const curso = await q1('select id, titulo, slug from cursos where id = $1', [id(c.params.id)]);
  if (!curso) throw new ErrorHttp(404, 'Ese curso no existe.');
  const u = await q1('select id, nombre, email from usuarios where email = $1', [email]);
  if (!u) throw new ErrorHttp(404, 'No hay ninguna cuenta con ese email. La persona tiene que registrarse primero.');
  await transaccion(async (cl) => {
    await cl.query(
      `insert into inscripciones (usuario_id, curso_id, origen) values ($1, $2, $3)
       on conflict (usuario_id, curso_id) do update set estado = 'activa',
         origen = case when excluded.origen = 'transferencia' then excluded.origen else inscripciones.origen end`,
      [u.id, curso.id, transferencia_ars ? 'transferencia' : 'admin'],
    );
    if (transferencia_ars) {
      await cl.query(
        `insert into pagos (usuario_id, curso_id, proveedor, moneda, monto_centavos, estado, aprobado_at, detalle)
         values ($1, $2, 'transferencia', 'ARS', $3, 'aprobado', now(), $4)`,
        [u.id, curso.id, transferencia_ars * 100, JSON.stringify({ cargado_por: c.usuario.email })],
      );
    }
  });
  correoInscripcion(u.email, u.nombre, curso.titulo, curso.slug).catch(() => {});
});

ruta('PATCH', '/api/admin/inscripciones/:id', admin, async (c: CtxUsuario) => {
  const { estado } = z.object({ estado: z.enum(['activa', 'revocada']) }).parse(c.body);
  const i = await q1('update inscripciones set estado = $2 where id = $1 returning usuario_id, curso_id', [id(c.params.id), estado]);
  if (!i) throw new ErrorHttp(404, 'Esa inscripción no existe.');
  if (estado === 'activa') await emitirSiCorresponde(i.usuario_id, i.curso_id);
});

ruta('GET', '/api/admin/usuarios', admin, async (c: CtxUsuario) => {
  const busca = (c.url.searchParams.get('q') || '').trim().slice(0, 100);
  return {
    usuarios: await q(
      `select u.id, u.email, u.nombre, u.apellido, u.rol, u.pais, u.whatsapp, u.activo, u.sin_novedades, u.created_at, (u.email_verificado_at is not null) as email_verificado,
              (select count(*)::int from inscripciones where usuario_id = u.id and estado = 'activa') as cursos
         from usuarios u
        where $1 = '' or u.email ilike '%' || $1 || '%' or (u.nombre || ' ' || u.apellido) ilike '%' || $1 || '%'
        order by u.created_at desc limit 200`,
      [busca],
    ),
  };
});

ruta('PATCH', '/api/admin/usuarios/:id', admin, async (c: CtxUsuario) => {
  const d = z.object({ activo: z.boolean().optional(), rol: z.enum(['alumno', 'admin']).optional() }).parse(c.body);
  const usuarioId = id(c.params.id);
  if (usuarioId === c.usuario.id) throw new ErrorHttp(400, 'No podés cambiar tu propio rol ni deshabilitarte.');
  // El administrador de prueba entra sin contraseña: no puede dar permisos ni deshabilitar cuentas.
  if (esCuentaDemo(c.usuario.email)) throw new ErrorHttp(403, 'La cuenta de prueba no puede cambiar roles ni deshabilitar usuarios.');
  await q('update usuarios set activo = coalesce($2, activo), rol = coalesce($3, rol) where id = $1', [usuarioId, d.activo ?? null, d.rol ?? null]);
  if (d.activo === false) await q('delete from sesiones where usuario_id = $1', [usuarioId]);
});

ruta('GET', '/api/admin/pagos', admin, async () => ({
  pagos: await q(
    `select p.id, p.proveedor, p.moneda, p.monto_centavos, p.estado, p.created_at, p.aprobado_at, p.pago_externo_id,
            u.email, u.nombre, u.apellido, c.titulo as curso
       from pagos p join usuarios u on u.id = p.usuario_id join cursos c on c.id = p.curso_id
      order by p.created_at desc limit 500`,
  ),
}));

ruta('GET', '/api/admin/certificados', admin, async () => ({
  certificados: await q(
    `select ce.id, ce.codigo, ce.nombre_alumno, ce.titulo_curso, ce.nota, ce.emitido_at, ce.revocado_at, ce.motivo_revocacion, u.email
       from certificados ce join usuarios u on u.id = ce.usuario_id order by ce.emitido_at desc limit 500`,
  ),
}));

ruta('PATCH', '/api/admin/certificados/:id', admin, async (c: CtxUsuario) => {
  const d = z.object({ revocado: z.boolean(), motivo: z.string().trim().max(500).optional() }).parse(c.body);
  if (d.revocado && !d.motivo) throw new ErrorHttp(400, 'Indicá el motivo de la revocación.');
  await q(
    `update certificados set revocado_at = case when $2 then coalesce(revocado_at, now()) else null end,
            motivo_revocacion = case when $2 then $3 else null end where id = $1`,
    [id(c.params.id), d.revocado, d.motivo ?? null],
  );
});

// ---------------------------------------------------------------------------
// Inscriptos de todos los cursos (con filtro por curso) y su planilla
// ---------------------------------------------------------------------------

async function listarInscripciones(cursoId: string | null) {
  return q(
    `select i.id as inscripcion_id, i.estado, i.origen, i.created_at, c.id as curso_id, c.titulo as curso,
            u.email, u.nombre, u.apellido, u.pais, u.whatsapp,
            -- En vivo: encuentros cumplidos (asistencia o grabación vista), como el certificado.
            case when c.modalidad = 'en_vivo' then (select count(*)::int from modulos where curso_id = c.id)
                 else (select count(*)::int from clases where curso_id = c.id) end as total_clases,
            case when c.modalidad = 'en_vivo' then (select count(*)::int from modulos m where m.curso_id = c.id and ${CUMPLIDO_SQL('m', 'u.id')})
                 else (select count(*)::int from progreso p join clases cl on cl.id = p.clase_id where p.usuario_id = u.id and cl.curso_id = c.id) end as clases_vistas,
            (select max(nota) from intentos_examen where usuario_id = u.id and curso_id = c.id) as mejor_nota,
            (select codigo from certificados where usuario_id = u.id and curso_id = c.id and revocado_at is null) as certificado,
            (select p.monto_centavos from pagos p where p.usuario_id = u.id and p.curso_id = c.id and p.estado = 'aprobado' order by p.aprobado_at desc nulls last limit 1) as pago_centavos,
            (select p.moneda from pagos p where p.usuario_id = u.id and p.curso_id = c.id and p.estado = 'aprobado' order by p.aprobado_at desc nulls last limit 1) as pago_moneda
       from inscripciones i join usuarios u on u.id = i.usuario_id join cursos c on c.id = i.curso_id
      where ($1::uuid is null or i.curso_id = $1::uuid)
      order by i.created_at desc limit 5000`,
    [cursoId],
  );
}

ruta('GET', '/api/admin/inscripciones', admin, async (c: CtxUsuario) => {
  const curso = c.url.searchParams.get('curso');
  return { inscripciones: await listarInscripciones(curso ? id(curso) : null) };
});

const ORIGEN_TEXTO: Record<string, string> = { gratis: 'Gratis', stripe: 'Stripe', mercadopago: 'Mercado Pago', simulado: 'Prueba', admin: 'Alta manual', transferencia: 'Transferencia' };

/** Planilla para Excel o Google Sheets: separada por punto y coma y con BOM, para que respete los acentos. */
ruta('GET', '/api/admin/inscripciones/planilla', admin, async (c: CtxUsuario) => {
  const curso = c.url.searchParams.get('curso');
  const filas = await listarInscripciones(curso ? id(curso) : null);
  const celda = (v: unknown) => {
    const t = v === null || v === undefined ? '' : String(v);
    return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const fecha = (d: Date) => new Date(d).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' });
  const lineas = [
    ['Curso', 'Nombre', 'Apellido', 'Email', 'WhatsApp', 'País', 'Ingresó por', 'Pagó', 'Moneda', 'Fecha', 'Estado', 'Clases vistas', 'Total de clases', 'Mejor nota', 'Certificado'],
    ...filas.map((f) => [
      f.curso, f.nombre, f.apellido, f.email, f.whatsapp ? `+${f.whatsapp}` : '', f.pais, ORIGEN_TEXTO[f.origen] ?? f.origen,
      f.pago_centavos == null ? '' : (f.pago_centavos / 100).toFixed(2).replace('.', ','), f.pago_moneda ?? '',
      fecha(f.created_at), f.estado === 'activa' ? 'Activa' : 'Sin acceso', f.clases_vistas, f.total_clases, f.mejor_nota ?? '', f.certificado ?? '',
    ]),
  ];
  const texto = '\ufeff' + lineas.map((l) => l.map(celda).join(';')).join('\r\n') + '\r\n';
  const hoy = new Date().toISOString().slice(0, 10);
  c.res.statusCode = 200;
  c.res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  c.res.setHeader('Content-Disposition', `attachment; filename="inscriptos-${hoy}.csv"`);
  c.res.setHeader('Cache-Control', 'no-store');
  c.res.end(texto);
});

// ---------------------------------------------------------------------------
// Imágenes (portadas): el navegador las achica y las manda en base64
// ---------------------------------------------------------------------------

const MAX_IMAGEN = 1_200_000;

ruta('POST', '/api/admin/imagenes', { ...admin, limite: { max: 60, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  const { tipo, base64 } = z.object({
    tipo: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    base64: z.string().min(100).max(Math.ceil((MAX_IMAGEN * 4) / 3) + 8),
  }).parse(c.body);
  const datos = Buffer.from(base64, 'base64');
  if (datos.length > MAX_IMAGEN) throw new ErrorHttp(413, 'La imagen es demasiado grande.');
  // Firma del archivo: que sea de verdad la imagen que dice ser.
  const firmas: Record<string, (b: Buffer) => boolean> = {
    'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
    'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'image/webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  };
  if (!firmas[tipo](datos)) throw new ErrorHttp(400, 'El archivo no es una imagen válida.');
  const fila = await q1('insert into imagenes (tipo, datos, subida_por) values ($1, $2, $3) returning id', [tipo, datos, c.usuario.id]);
  return { url: `/api/imagenes/${fila.id}` };
});

// Curso en vivo: manda a todos los inscriptos las fechas y el enlace de Zoom.
ruta('POST', '/api/admin/cursos/:id/avisar-vivo', { ...admin, limite: { max: 6, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  if (esCuentaDemo(c.usuario.email)) throw new ErrorHttp(403, 'La cuenta de prueba no puede mandar correos a los alumnos.');
  const curso = await q1('select id, titulo, slug, modalidad, fechas_texto, enlace_vivo from cursos where id = $1', [id(c.params.id)]);
  if (!curso) throw new ErrorHttp(404, 'Ese curso no existe.');
  if (curso.modalidad !== 'en_vivo') throw new ErrorHttp(400, 'Este curso no es en vivo.');
  if (!curso.enlace_vivo) throw new ErrorHttp(400, 'Primero cargá y guardá el enlace de Zoom.');
  const alumnos = await q(
    `select u.email, u.nombre from inscripciones i join usuarios u on u.id = i.usuario_id where i.curso_id = $1 and i.estado = 'activa' and u.activo`,
    [curso.id],
  );
  let enviados = 0;
  for (const a of alumnos) {
    try {
      await correoEnlaceVivo(a.email, a.nombre, curso.titulo, curso.slug, curso.fechas_texto, curso.enlace_vivo);
      enviados++;
    } catch (e) {
      console.error('[admin] aviso en vivo a', a.email, e);
    }
  }
  return { enviados, total: alumnos.length };
});

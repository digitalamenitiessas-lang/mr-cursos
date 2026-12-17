// Experiencia del alumno: opiniones del curso, apuntes por clase, búsqueda dentro del curso
// y el recordatorio para retomar cuando deja de entrar.

import { readFile, stat } from 'node:fs/promises';
import { z } from 'zod';
import { ruta, ErrorHttp, type Ctx, type CtxUsuario } from './http';
import { q, q1 } from './db';
import { cursoParaCursar } from './cursos';
import { claseCursable } from './campus';
import { rutaSubtitulos } from './archivos';
import { correoPedirOpinion, correoReenganche, correoRecordatorioNivelacion, correoRecordatorioPago } from './correo';
import { PRODUCCION } from './config';
import { PRECIO_ARS } from './precios';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = (v: string) => { if (!UUID.test(v)) throw new ErrorHttp(404, 'No existe.'); return v; };
const admin = { acceso: 'admin' as const };
const nombreCorto = (nombre: string, apellido: string) => `${nombre} ${(apellido || '').slice(0, 1)}${apellido ? '.' : ''}`.trim();

// ---------------------------------------------------------------------------
// Opiniones (las deja quien cursó; se muestran en la página del curso)
// ---------------------------------------------------------------------------

ruta('GET', '/api/cursos/:slug/opiniones', {}, async (c: Ctx) => {
  const curso = await q1(`select id from cursos where slug = $1 and estado in ('publicado', 'proximamente')`, [c.params.slug]);
  if (!curso) throw new ErrorHttp(404, 'Ese curso no existe.');
  const resumen = await q1(
    `select count(*)::int as cantidad, round(avg(estrellas)::numeric, 1)::float as promedio from opiniones where curso_id = $1 and not oculta`,
    [curso.id],
  );
  const filas = await q(
    `select o.id, o.estrellas, o.texto, o.created_at, u.nombre, u.apellido
       from opiniones o join usuarios u on u.id = o.usuario_id
      where o.curso_id = $1 and not o.oculta and o.texto <> '' order by o.estrellas desc, o.created_at desc limit 12`,
    [curso.id],
  );
  return { ...resumen, opiniones: filas.map(({ nombre, apellido, ...o }) => ({ ...o, autor: nombreCorto(nombre, apellido) })) };
});

ruta('GET', '/api/aprender/:slug/opinion', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  const curso = await cursoParaCursar(c, c.params.slug);
  return { opinion: await q1('select estrellas, texto from opiniones where usuario_id = $1 and curso_id = $2', [c.usuario.id, curso.id]) };
});

ruta('PUT', '/api/aprender/:slug/opinion', { acceso: 'usuario', limite: { max: 20, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  const d = z.object({ estrellas: z.number().int().min(1).max(5), texto: z.string().trim().max(1500) }).parse(c.body);
  const curso = await cursoParaCursar(c, c.params.slug);
  // Cursó algo: vio una clase grabada o dio el presente en un encuentro en vivo.
  const cursado = await q1(
    `select (select count(*) from progreso p join clases cl on cl.id = p.clase_id where p.usuario_id = $1 and cl.curso_id = $2)
          + (select count(*) from asistencias a where a.usuario_id = $1 and a.curso_id = $2) as n`,
    [c.usuario.id, curso.id],
  );
  if (!Number(cursado?.n) && c.usuario.rol !== 'admin') throw new ErrorHttp(403, 'Opiná después de ver una clase o de participar de un encuentro.');
  await q(
    `insert into opiniones (usuario_id, curso_id, estrellas, texto) values ($1, $2, $3, $4)
     on conflict (usuario_id, curso_id) do update set estrellas = excluded.estrellas, texto = excluded.texto, updated_at = now()`,
    [c.usuario.id, curso.id, d.estrellas, d.texto],
  );
  return { ok: true };
});

ruta('GET', '/api/admin/opiniones', admin, async () => ({
  opiniones: await q(
    `select o.id, o.estrellas, o.texto, o.oculta, o.created_at, u.nombre, u.apellido, u.email, cu.titulo as curso, cu.slug
       from opiniones o join usuarios u on u.id = o.usuario_id join cursos cu on cu.id = o.curso_id
      order by o.created_at desc limit 300`,
  ),
}));

ruta('POST', '/api/admin/opiniones/:id/ocultar', admin, async (c: CtxUsuario) => {
  const { oculta } = z.object({ oculta: z.boolean() }).parse(c.body);
  await q('update opiniones set oculta = $2 where id = $1', [id(c.params.id), oculta]);
});

// ---------------------------------------------------------------------------
// Apuntes del alumno (privados, con el minuto del video)
// ---------------------------------------------------------------------------

ruta('GET', '/api/clases/:id/apuntes', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  const cl = await claseCursable(c, c.params.id);
  return {
    apuntes: await q(
      'select id, segundo, texto, created_at from apuntes where usuario_id = $1 and clase_id = $2 order by segundo nulls last, created_at',
      [c.usuario.id, cl.id],
    ),
  };
});

ruta('POST', '/api/clases/:id/apuntes', { acceso: 'usuario', limite: { max: 200, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  const d = z.object({ texto: z.string().trim().min(1).max(4000), segundo: z.number().min(0).max(86_400).nullish() }).parse(c.body);
  const cl = await claseCursable(c, c.params.id);
  const total = await q1('select count(*)::int as n from apuntes where usuario_id = $1', [c.usuario.id]);
  if (total.n >= 2000) throw new ErrorHttp(429, 'Llegaste al máximo de apuntes. Borrá alguno para sumar otro.');
  return {
    apunte: await q1(
      'insert into apuntes (usuario_id, clase_id, segundo, texto) values ($1, $2, $3, $4) returning id, segundo, texto, created_at',
      [c.usuario.id, cl.id, d.segundo == null ? null : Math.floor(d.segundo), d.texto],
    ),
  };
});

ruta('DELETE', '/api/apuntes/:id', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  await q('delete from apuntes where id = $1 and usuario_id = $2', [id(c.params.id), c.usuario.id]);
});

// ---------------------------------------------------------------------------
// Mi caja de herramientas: lo que el alumno construyó y quiere conservar (pedidos, instrucciones, skills)
// ---------------------------------------------------------------------------

const TIPOS_HERRAMIENTA = ['pedido', 'instrucciones', 'skill', 'herramienta', 'otro'] as const;

ruta('GET', '/api/aprender/:slug/herramientas', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  const curso = await cursoParaCursar(c, c.params.slug);
  return {
    herramientas: await q(
      'select id, tipo, titulo, contenido, created_at, updated_at from herramientas where usuario_id = $1 and curso_id = $2 order by created_at desc',
      [c.usuario.id, curso.id],
    ),
  };
});

const esquemaHerramienta = z.object({
  tipo: z.enum(TIPOS_HERRAMIENTA).default('pedido'),
  titulo: z.string().trim().min(2, 'Ponele un nombre.').max(140),
  contenido: z.string().trim().min(1, 'No hay nada para guardar.').max(20_000),
});

ruta('POST', '/api/aprender/:slug/herramientas', { acceso: 'usuario', limite: { max: 120, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  const d = esquemaHerramienta.parse(c.body);
  const curso = await cursoParaCursar(c, c.params.slug);
  const total = await q1('select count(*)::int as n from herramientas where usuario_id = $1', [c.usuario.id]);
  if (total.n >= 300) throw new ErrorHttp(429, 'Tu caja está llena. Borrá algo para sumar otra herramienta.');
  return {
    herramienta: await q1(
      `insert into herramientas (usuario_id, curso_id, tipo, titulo, contenido) values ($1, $2, $3, $4, $5)
       returning id, tipo, titulo, contenido, created_at, updated_at`,
      [c.usuario.id, curso.id, d.tipo, d.titulo, d.contenido],
    ),
  };
});

ruta('PATCH', '/api/herramientas/:id', { acceso: 'usuario', limite: { max: 300, ventanaSeg: 3600 } }, async (c: CtxUsuario) => {
  const d = esquemaHerramienta.parse(c.body);
  const h = await q1(
    `update herramientas set tipo = $3, titulo = $4, contenido = $5, updated_at = now() where id = $1 and usuario_id = $2
     returning id, tipo, titulo, contenido, created_at, updated_at`,
    [id(c.params.id), c.usuario.id, d.tipo, d.titulo, d.contenido],
  );
  if (!h) throw new ErrorHttp(404, 'Esa herramienta no existe.');
  return { herramienta: h };
});

ruta('DELETE', '/api/herramientas/:id', { acceso: 'usuario' }, async (c: CtxUsuario) => {
  await q('delete from herramientas where id = $1 and usuario_id = $2', [id(c.params.id), c.usuario.id]);
});

// ---------------------------------------------------------------------------
// Buscar dentro del curso: títulos, resúmenes, material y lo que se dice en cada video
// ---------------------------------------------------------------------------

const normal = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
interface Cue { segundo: number; texto: string }
const cacheVtt = new Map<string, { mtime: number; cues: Cue[] }>();

async function cuesDe(archivoId: string): Promise<Cue[]> {
  const ruta = rutaSubtitulos(archivoId);
  const info = await stat(ruta).catch(() => null);
  if (!info) return [];
  const guardado = cacheVtt.get(archivoId);
  if (guardado && guardado.mtime === info.mtimeMs) return guardado.cues;
  const cues: Cue[] = [];
  for (const bloque of (await readFile(ruta, 'utf8')).split(/\r?\n\r?\n/)) {
    const m = /(\d+):(\d{2}):(\d{2})[.,]\d+\s+-->|(\d+):(\d{2})[.,]\d+\s+-->/.exec(bloque);
    if (!m) continue;
    const segundo = m[1] != null ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number(m[4]) * 60 + Number(m[5]);
    const texto = bloque.split(/\r?\n/).filter((l) => l && !l.includes('-->') && !/^\d+$/.test(l) && l !== 'WEBVTT').join(' ').trim();
    if (texto) cues.push({ segundo, texto });
  }
  cacheVtt.set(archivoId, { mtime: info.mtimeMs, cues });
  return cues;
}

function fragmento(texto: string, termino: string): string {
  const i = normal(texto).indexOf(termino);
  if (i < 0) return texto.slice(0, 140);
  // Se corta en espacios para no partir palabras.
  let desde = Math.max(0, i - 60);
  if (desde > 0) desde = texto.indexOf(' ', desde) + 1 || desde;
  let hasta = Math.min(texto.length, i + termino.length + 80);
  if (hasta < texto.length) hasta = texto.lastIndexOf(' ', hasta) > i + termino.length ? texto.lastIndexOf(' ', hasta) : hasta;
  return `${desde > 0 ? '…' : ''}${texto.slice(desde, hasta).trim()}${hasta < texto.length ? '…' : ''}`;
}

ruta('GET', '/api/aprender/:slug/buscar', { acceso: 'usuario', limite: { max: 120, ventanaSeg: 600 } }, async (c: CtxUsuario) => {
  const termino = normal((c.url.searchParams.get('q') || '').trim()).slice(0, 80);
  if (termino.length < 3) return { resultados: [] };
  const curso = await cursoParaCursar(c, c.params.slug);
  const clases = await q(
    `select cl.id, cl.titulo, cl.resumen, cl.material, v.id as video_id, coalesce(v.subtitulos, false) as subtitulos
       from clases cl join modulos m on m.id = cl.modulo_id left join archivos v on v.id = cl.video_id
      where cl.curso_id = $1 and ($2 or m.disponible_desde is null or m.disponible_desde <= now())
      order by m.orden, cl.orden`,
    [curso.id, c.usuario.rol === 'admin'],
  );
  const resultados: Array<{ clase_id: string; clase: string; segundo: number | null; texto: string }> = [];
  for (const cl of clases) {
    if (normal(cl.titulo).includes(termino)) resultados.push({ clase_id: cl.id, clase: cl.titulo, segundo: null, texto: 'En el título de la clase' });
    for (const campo of [cl.resumen, cl.material]) {
      if (campo && normal(campo).includes(termino)) { resultados.push({ clase_id: cl.id, clase: cl.titulo, segundo: null, texto: fragmento(campo, termino) }); break; }
    }
    if (cl.video_id && cl.subtitulos) {
      const cues = await cuesDe(cl.video_id);
      let ultimo = -60;
      for (let i = 0; i < cues.length; i++) {
        // Se mira cada frase junto con la siguiente: una búsqueda de dos palabras puede caer en el corte.
        const texto = `${cues[i].texto} ${cues[i + 1]?.texto ?? ''}`;
        if (!normal(texto).includes(termino) || cues[i].segundo - ultimo < 30) continue;
        // Si está entera en la frase siguiente, se encuentra ahí (con su minuto exacto).
        if (!normal(cues[i].texto).includes(termino) && cues[i + 1] && normal(cues[i + 1].texto).includes(termino)) continue;
        ultimo = cues[i].segundo;
        resultados.push({ clase_id: cl.id, clase: cl.titulo, segundo: cues[i].segundo, texto: fragmento(texto, termino) });
        if (resultados.length >= 40) break;
      }
    }
    if (resultados.length >= 40) break;
  }
  return { resultados };
});

// ---------------------------------------------------------------------------
// Recordatorio para retomar: si un alumno no entra hace 7 días y no terminó, un mail con dónde quedó.
// Uno por cada período sin entrar; nunca a quien lo desactivó en su cuenta ni a cuentas de prueba.
// ---------------------------------------------------------------------------

const DIAS_SIN_ENTRAR = 7;
const MAX_POR_VUELTA = 40; // cuida el cupo diario de correos

export async function recordarRetomar() {
  // Solo en horario razonable (de 9 a 21, hora argentina).
  const hora = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Argentina/Tucuman', hour: 'numeric', hour12: false }));
  if (hora < 9 || hora >= 21) return;
  const filas = await q(
    `with actividad as (
       select i.id, i.usuario_id, i.curso_id, i.recordado_at,
              greatest(i.created_at,
                       (select max(po.updated_at) from posiciones po join clases cl on cl.id = po.clase_id where po.usuario_id = i.usuario_id and cl.curso_id = i.curso_id),
                       (select max(p.completada_at) from progreso p join clases cl on cl.id = p.clase_id where p.usuario_id = i.usuario_id and cl.curso_id = i.curso_id)) as ultima,
              (select count(*)::int from clases where curso_id = i.curso_id) as total,
              (select count(*)::int from progreso p join clases cl on cl.id = p.clase_id where p.usuario_id = i.usuario_id and cl.curso_id = i.curso_id) as vistas
         from inscripciones i
        where i.estado = 'activa')
     select a.id, a.vistas, a.total, u.email, u.nombre, cu.titulo, cu.slug,
            (select json_build_object('clase_id', cl.id, 'titulo', cl.titulo)
               from posiciones po join clases cl on cl.id = po.clase_id
              where po.usuario_id = a.usuario_id and cl.curso_id = a.curso_id order by po.updated_at desc limit 1) as seguir
       from actividad a join usuarios u on u.id = a.usuario_id join cursos cu on cu.id = a.curso_id
      where cu.estado = 'publicado' and cu.modalidad = 'grabado' and u.activo and not u.sin_recordatorios
        and u.email not like '%@cursos.demo' and u.rol = 'alumno'
        and a.total > 0 and a.vistas < a.total
        and a.ultima < now() - interval '${DIAS_SIN_ENTRAR} days' and a.ultima > now() - interval '60 days'
        and (a.recordado_at is null or a.recordado_at < a.ultima)
      order by a.ultima desc limit ${MAX_POR_VUELTA}`,
  );
  for (const f of filas) {
    // Se marca antes de mandar: si el correo falla no se reintenta en bucle.
    await q('update inscripciones set recordado_at = now() where id = $1', [f.id]);
    await correoReenganche(f.email, f.nombre, f.titulo, f.slug, f.seguir, f.total - f.vistas).catch((e) => console.error('[recordatorio]', e.message));
  }
  if (filas.length) console.log(`[recordatorio] ${filas.length} alumnos invitados a retomar`);
}

// ---------------------------------------------------------------------------
// Test de nivelación: un mail por día, desde las 10 (hora argentina), a cada inscripto de un curso en vivo
// que todavía no lo respondió, hasta el día anterior al primer encuentro. No a quien se inscribió hoy
// (ya recibió la invitación con la confirmación), ni a quien desactivó los recordatorios, ni a cuentas de prueba.
// ---------------------------------------------------------------------------

const HORA_NIVELACION = 10;

export async function recordarNivelacion(forzar = false): Promise<number> {
  const hora = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Argentina/Tucuman', hour: 'numeric', hour12: false }));
  if (!forzar && (hora < HORA_NIVELACION || hora >= 21)) return 0;
  const filas = await q(
    `with cursos_test as (
       select cu.id, cu.titulo, cu.slug,
              (select count(*)::int from nivelacion_preguntas p where p.curso_id = cu.id and p.activa) as preguntas,
              (select (min(m.inicio) at time zone 'America/Argentina/Buenos_Aires')::date - 1 from modulos m
                where m.curso_id = cu.id and m.inicio is not null) as hasta
         from cursos cu
        where cu.modalidad = 'en_vivo' and cu.estado = 'publicado'),
     hoy as (select (now() at time zone 'America/Argentina/Buenos_Aires')::date as dia)
     select i.id, u.email, u.nombre, c.titulo, c.slug, c.preguntas,
            to_char(c.hasta, 'YYYY-MM-DD') as hasta, to_char(hoy.dia, 'YYYY-MM-DD') as hoy
       from inscripciones i
       join cursos_test c on c.id = i.curso_id
       join usuarios u on u.id = i.usuario_id
       cross join hoy
      where i.estado = 'activa' and c.preguntas > 0 and c.hasta is not null and hoy.dia <= c.hasta
        and (i.created_at at time zone 'America/Argentina/Buenos_Aires')::date < hoy.dia
        and (i.nivelacion_recordado_el is null or i.nivelacion_recordado_el < hoy.dia)
        and not exists (select 1 from nivelaciones n where n.usuario_id = i.usuario_id and n.curso_id = i.curso_id)
        and u.activo and not u.sin_recordatorios and u.rol = 'alumno'
        and (u.email not like '%@cursos.demo' or $1)
      limit ${MAX_POR_VUELTA}`,
    [forzar],
  );
  for (const f of filas) {
    // Se marca antes de mandar: si el correo falla no se reintenta en el día.
    await q('update inscripciones set nivelacion_recordado_el = $2 where id = $1', [f.id, f.hoy]);
    await correoRecordatorioNivelacion(f.email, f.nombre, f.titulo, f.slug, f.hasta, f.hoy, f.preguntas)
      .catch((e) => console.error('[nivelacion]', e.message));
  }
  if (filas.length) console.log(`[nivelacion] ${filas.length} recordatorios del test enviados`);
  return filas.length;
}

// ---------------------------------------------------------------------------
// Pago sin terminar: un mail por día, desde las 10, a quien empezó a pagar un curso en vivo y no quedó inscripto,
// con el pago por transferencia como opción, hasta el día anterior al primer encuentro. No si el pago lo empezó hoy,
// ni si es de hace más de 30 días, ni a quien desactivó los recordatorios.
// ---------------------------------------------------------------------------

export async function recordarPago(forzar = false): Promise<number> {
  const hora = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Argentina/Tucuman', hour: 'numeric', hour12: false }));
  if (!forzar && (hora < HORA_NIVELACION || hora >= 21)) return 0;
  const filas = await q(
    `with hoy as (select (now() at time zone 'America/Argentina/Buenos_Aires')::date as dia),
     pendientes as (
       select p.usuario_id, p.curso_id, max(p.created_at) as ultimo
         from pagos p
        where p.estado <> 'aprobado' and p.created_at > now() - interval '30 days'
        group by 1, 2)
     select pe.usuario_id, pe.curso_id, u.email, u.nombre, cu.titulo, cu.slug, ${PRECIO_ARS('cu')} as precio_ars_centavos, cu.fechas_texto,
            to_char(hoy.dia, 'YYYY-MM-DD') as hoy
       from pendientes pe
       join cursos cu on cu.id = pe.curso_id
       join usuarios u on u.id = pe.usuario_id
       cross join hoy
      where cu.modalidad = 'en_vivo' and cu.estado = 'publicado' and cu.precio_ars_centavos > 0
        and hoy.dia < (select (min(m.inicio) at time zone 'America/Argentina/Buenos_Aires')::date from modulos m
                        where m.curso_id = cu.id and m.inicio is not null)
        and (pe.ultimo at time zone 'America/Argentina/Buenos_Aires')::date < hoy.dia
        and not exists (select 1 from inscripciones i where i.usuario_id = pe.usuario_id and i.curso_id = pe.curso_id and i.estado = 'activa')
        and not exists (select 1 from recordatorios_pago r where r.usuario_id = pe.usuario_id and r.curso_id = pe.curso_id and r.ultimo_el >= hoy.dia)
        and u.activo and not u.sin_recordatorios and u.rol = 'alumno'
        and (u.email not like '%@cursos.demo' or $1)
      limit ${MAX_POR_VUELTA}`,
    [forzar],
  );
  for (const f of filas) {
    await q(
      `insert into recordatorios_pago (usuario_id, curso_id, ultimo_el) values ($1, $2, $3)
       on conflict (usuario_id, curso_id) do update set ultimo_el = excluded.ultimo_el`,
      [f.usuario_id, f.curso_id, f.hoy],
    );
    await correoRecordatorioPago(f.email, f.nombre, f.titulo, f.slug, f.precio_ars_centavos, f.fechas_texto)
      .catch((e) => console.error('[pago]', e.message));
  }
  if (filas.length) console.log(`[pago] ${filas.length} recordatorios de pago enviados`);
  return filas.length;
}

// Solo desarrollo: las pruebas automáticas disparan el recordatorio sin esperar la hora.
if (!PRODUCCION) {
  ruta('POST', '/api/dev/recordar-nivelacion', {}, async () => ({ enviados: await recordarNivelacion(true) }));
  ruta('POST', '/api/dev/recordar-pago', {}, async () => ({ enviados: await recordarPago(true) }));
}

/** Pide la opinión por mail al terminar el curso: una vez por alumno y curso, entre las 10 y las 21. */
export async function pedirOpiniones(forzar = false): Promise<number> {
  const hora = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Argentina/Tucuman', hour: 'numeric', hour12: false }));
  if (!forzar && (hora < 10 || hora >= 21)) return 0;
  const filas = await q(
    `with terminados as (
       -- En vivo: pasaron dos horas del último encuentro (hasta 14 días); solo a quien dio el presente.
       select i.usuario_id, i.curso_id
         from inscripciones i
         join cursos cu on cu.id = i.curso_id and cu.modalidad = 'en_vivo'
        where i.estado = 'activa'
          and (select max(coalesce(m.fin, m.inicio + interval '3 hours')) from modulos m where m.curso_id = cu.id)
              between now() - interval '14 days' and now() - interval '2 hours'
          and exists (select 1 from asistencias a where a.usuario_id = i.usuario_id and a.curso_id = i.curso_id)
       union
       -- Grabado: le salió el certificado en los últimos 14 días.
       select ce.usuario_id, ce.curso_id from certificados ce
        where ce.revocado_at is null and ce.emitido_at between now() - interval '14 days' and now() - interval '1 hour')
     select t.usuario_id, t.curso_id, u.email, u.nombre, cu.titulo, cu.slug
       from terminados t
       join usuarios u on u.id = t.usuario_id
       join cursos cu on cu.id = t.curso_id
      where not exists (select 1 from opiniones o where o.usuario_id = t.usuario_id and o.curso_id = t.curso_id)
        and not exists (select 1 from pedidos_opinion p where p.usuario_id = t.usuario_id and p.curso_id = t.curso_id)
        and u.activo and not u.sin_recordatorios and u.rol = 'alumno'
        and (u.email not like '%@cursos.demo' or $1)
      limit ${MAX_POR_VUELTA}`,
    [forzar],
  );
  for (const f of filas) {
    await q('insert into pedidos_opinion (usuario_id, curso_id) values ($1, $2) on conflict do nothing', [f.usuario_id, f.curso_id]);
    await correoPedirOpinion(f.email, f.nombre, f.titulo, f.slug).catch((e) => console.error('[opinion]', e.message));
  }
  if (filas.length) console.log(`[opinion] ${filas.length} pedidos de opinión enviados`);
  return filas.length;
}

export function iniciarRecordatorios() {
  const correr = () => void recordarRetomar().catch((e) => console.error('[recordatorio]', (e as Error).message));
  setTimeout(correr, 5 * 60_000).unref();
  setInterval(correr, 6 * 3600_000).unref();
  const nivelacion = () => {
    void recordarNivelacion().catch((e) => console.error('[nivelacion]', (e as Error).message));
    void recordarPago().catch((e) => console.error('[pago]', (e as Error).message));
    void pedirOpiniones().catch((e) => console.error('[opinion]', (e as Error).message));
  };
  setTimeout(nivelacion, 3 * 60_000).unref();
  setInterval(nivelacion, 3600_000).unref();
}

// Prueba de punta a punta de lo crítico: cuenta, pago, acceso a videos y archivos, certificado y permisos.
//   npm test          → la corre sobre una base y un servidor descartables (scripts/pruebas.mjs); el deploy la exige
//   npm run test:e2e  → contra el servidor de npm run dev (sin las pruebas que escriben en la base o el disco)
// Recorre: registro → verificación de email → curso gratis → avance → certificado → verificación pública
//          → curso pago (pago simulado) → examen → certificado con nota → permisos y panel de administración.

import { createHash } from 'node:crypto';

const BASE = process.env.API_URL || 'http://127.0.0.1:3170';
let fallas = 0;

function cliente() {
  let cookie = '';
  return async (metodo, camino, body, cabeceras = {}) => {
    const crudo = Buffer.isBuffer(body);
    const r = await fetch(BASE + camino, {
      method: metodo,
      headers: {
        ...(body ? { 'Content-Type': crudo ? 'application/octet-stream' : 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...cabeceras,
      },
      body: body ? (crudo ? body : JSON.stringify(body)) : undefined,
    });
    const puesta = r.headers.get('set-cookie');
    if (puesta) cookie = puesta.split(';')[0];
    const tipo = r.headers.get('content-type') || '';
    const datos = tipo.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer());
    return { status: r.status, datos, tipo, cabeceras: r.headers };
  };
}

function ok(condicion, nombre, extra = '') {
  if (condicion) console.log(`  ✓ ${nombre}`);
  else { fallas++; console.log(`  ✗ ${nombre} ${extra}`); }
}

const sello = Date.now().toString(36);
const email = `alumna-${sello}@prueba.test`;
const alumna = cliente();
const anonimo = cliente();
const admin = cliente();

console.log('Cuenta');
let r = await alumna('POST', '/api/auth/registro', { email, nombre: 'Ana', apellido: 'Pérez Ñandú', password: 'clave-segura-1' });
ok(r.status === 200 && r.datos.usuario.email_verificado === false, 'registro deja la sesión abierta y el email sin verificar', JSON.stringify(r.datos));
r = await alumna('POST', '/api/auth/registro', { email, nombre: 'Ana', apellido: 'Pérez', password: 'clave-segura-1' });
ok(r.status === 409, 'no permite registrar dos veces el mismo email');
r = await anonimo('GET', '/api/dev/correos');
const enlace = r.datos.correos.find((c) => c.para === email && c.enlace.includes('verificar-email'))?.enlace;
ok(Boolean(enlace), 'se envió el correo de verificación');
r = await anonimo('POST', '/api/auth/verificar', { token: new URL(enlace).searchParams.get('token') });
ok(r.status === 200, 'el enlace verifica el email');
r = await anonimo('POST', '/api/auth/verificar', { token: new URL(enlace).searchParams.get('token') });
ok(r.status === 400, 'el enlace no sirve dos veces');
r = await cliente()('POST', '/api/auth/ingresar', { email, password: 'incorrecta' });
ok(r.status === 401, 'rechaza una contraseña incorrecta');

console.log('Acceso sin sesión');
r = await anonimo('GET', '/api/cursos');
ok(r.status === 200 && r.datos.cursos.length >= 2, 'el catálogo es público');
ok(!JSON.stringify(r.datos).includes('youtube'), 'el catálogo no expone los videos');
r = await anonimo('GET', '/api/cursos/demo-prueba-digital');
ok(r.status === 200 && !JSON.stringify(r.datos).includes('youtube_id'), 'el detalle público no expone los videos');
r = await anonimo('GET', '/api/aprender/demo-prueba-digital');
ok(r.status === 401, 'el aula exige sesión');
r = await alumna('GET', '/api/aprender/demo-prueba-digital');
ok(r.status === 403 && r.datos.codigo === 'sin_inscripcion', 'el aula exige inscripción');

console.log('Curso gratuito');
r = await alumna('POST', '/api/cursos/demo-prueba-digital/inscribirme');
ok(r.status === 200, 'inscripción al curso gratuito');
r = await alumna('GET', '/api/aprender/demo-prueba-digital');
const clasesGratis = r.datos.curso.modulos.flatMap((m) => m.clases);
ok(r.status === 200 && clasesGratis.every((c) => c.youtube_id), 'inscripta, recibe los videos');
r = await alumna('POST', `/api/clases/${clasesGratis[0].id}/completar`, { completada: true });
ok(r.status === 200 && r.datos.certificado === null, 'con una clase de dos todavía no hay certificado');
r = await alumna('POST', `/api/clases/${clasesGratis[1].id}/completar`, { completada: true });
const codigo = r.datos.certificado;
ok(/^MR-[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(codigo || ''), `al completar todo se emite el certificado (${codigo})`);
r = await alumna('GET', `/api/certificados/${codigo}/pdf`);
ok(r.status === 200 && r.tipo.includes('pdf') && r.datos.subarray(0, 5).toString() === '%PDF-', `el PDF se genera (${r.datos.length} bytes)`);
r = await anonimo('GET', `/api/certificados/${codigo}/pdf`);
ok(r.status === 401, 'el PDF no se descarga sin sesión');
r = await anonimo('GET', `/api/verificar/${codigo.toLowerCase()}`);
ok(r.datos.estado === 'valido' && r.datos.nombre_alumno === 'Ana Pérez Ñandú', 'la verificación pública lo da por válido');
const huella = r.datos.huella;
ok(/^[0-9a-f]{64}$/.test(huella || '') && r.datos.bitcoin === null, 'la verificación trae la huella que se sella en Bitcoin (en pruebas no se pide el sello)');
r = await anonimo('GET', `/api/verificar/${codigo}/datos`);
ok(r.status === 200 && r.tipo.includes('text/plain') && createHash('sha256').update(r.datos).digest('hex') === huella
  && r.datos.toString().includes(`Código: ${codigo}`) && r.datos.toString().includes('Otorgado a: Ana Pérez Ñandú'),
  'los datos sellados se bajan y su huella coincide');
r = await anonimo('GET', `/api/verificar/${codigo}/ots`);
ok(r.status === 404, 'sin bloque de Bitcoin todavía no hay comprobante para bajar');
r = await anonimo('GET', '/api/verificar/MR-AAAAA-AAAAA');
ok(r.datos.estado === 'inexistente', 'un código inventado no valida');

console.log('Curso pago');
r = await alumna('POST', '/api/cursos/demo-ia-para-abogados/inscribirme');
ok(r.status === 402, 'un curso pago no admite inscripción gratuita');
r = await alumna('POST', '/api/pagos/iniciar', { slug: 'demo-ia-para-abogados', proveedor: 'simulado' });
ok(r.status === 200 && r.datos.url.includes('/pago/simulado'), 'inicia el pago');
const pagoId = new URL(r.datos.url).searchParams.get('pago');
r = await alumna('GET', '/api/aprender/demo-ia-para-abogados');
ok(r.status === 403, 'con el pago pendiente todavía no entra');
const otra = cliente();
await otra('POST', '/api/auth/registro', { email: `otra-${sello}@prueba.test`, nombre: 'Otra', apellido: 'Persona', password: 'clave-segura-2' });
r = await otra('POST', `/api/pagos/simulado/${pagoId}/aprobar`);
ok(r.status === 404, 'otra persona no puede aprobar un pago ajeno');
r = await otra('POST', '/api/pagos/confirmar', { pago: pagoId });
ok(r.status !== 200 || r.datos.estado !== 'aprobado', 'otra persona no puede consultar ni confirmar un pago ajeno');
r = await otra('POST', '/api/cursos/demo-prueba-digital/inscribirme');
ok(r.status === 200, 'una cuenta sin el email verificado igual puede inscribirse');
r = await alumna('POST', `/api/pagos/simulado/${pagoId}/aprobar`);
ok(r.status === 200, 'pago aprobado');
r = await alumna('POST', '/api/pagos/confirmar', { pago: pagoId });
ok(r.datos.estado === 'aprobado', 'el pago figura aprobado');
r = await alumna('POST', '/api/pagos/iniciar', { slug: 'demo-ia-para-abogados', proveedor: 'simulado' });
ok(r.status === 409, 'no deja pagar dos veces el mismo curso');

console.log('Examen');
r = await alumna('POST', '/api/aprender/demo-ia-para-abogados/examen/iniciar');
ok(r.status === 403, 'no se rinde sin completar las clases');
r = await alumna('GET', '/api/aprender/demo-ia-para-abogados');
for (const c of r.datos.curso.modulos.flatMap((m) => m.clases)) {
  const x = await alumna('POST', `/api/clases/${c.id}/completar`, { completada: true });
  if (x.datos.certificado) ok(false, 'no debe certificar sin examen');
}
r = await alumna('POST', '/api/aprender/demo-ia-para-abogados/examen/iniciar');
ok(r.status === 200 && r.datos.preguntas.length === 4 && !JSON.stringify(r.datos).includes('correcta'), 'el examen llega sin las respuestas');
let mal = Object.fromEntries(r.datos.preguntas.map((p) => [p.id, 5]));
r = await alumna('POST', `/api/examen/${r.datos.intento_id}/entregar`, { respuestas: mal });
ok(r.datos.aprobado === false && r.datos.certificado === null && !JSON.stringify(r.datos).includes('explicacion'), 'desaprobado: sin certificado y sin revelar respuestas');

// Para aprobar, las respuestas correctas se leen del panel de administración.
r = await admin('POST', '/api/auth/ingresar', { email: 'admin@cursos.test', password: 'admin-local-1234' });
ok(r.status === 200 && r.datos.usuario.rol === 'admin', 'ingresa el administrador');
r = await admin('GET', '/api/admin/cursos');
const cursoPago = r.datos.cursos.find((c) => c.slug === 'demo-ia-para-abogados');
r = await admin('GET', `/api/admin/cursos/${cursoPago.id}`);
const correctas = Object.fromEntries(r.datos.curso.preguntas.map((p) => [p.id, p.correcta]));
r = await alumna('POST', '/api/aprender/demo-ia-para-abogados/examen/iniciar');
const intento = r.datos.intento_id;
r = await alumna('POST', `/api/examen/${intento}/entregar`, { respuestas: correctas });
ok(r.datos.aprobado && r.datos.nota === 100 && Boolean(r.datos.certificado), `aprobado con 100: certificado ${r.datos.certificado}`);
const codigoPago = r.datos.certificado;
r = await alumna('POST', `/api/examen/${intento}/entregar`, { respuestas: correctas });
ok(r.status === 409, 'un examen no se entrega dos veces');
r = await anonimo('GET', `/api/verificar/${codigoPago}`);
ok(r.datos.estado === 'valido' && r.datos.nota === 100, 'el certificado con nota valida');

console.log('Administración');
r = await alumna('GET', '/api/admin/cursos');
ok(r.status === 403, 'una alumna no entra al panel');
r = await anonimo('GET', '/api/admin/pagos');
ok(r.status === 401, 'sin sesión no entra al panel');
r = await admin('POST', '/api/admin/cursos', { titulo: `Curso de prueba ${sello}` });
const nuevo = r.datos.id;
r = await admin('GET', `/api/admin/cursos/${nuevo}`);
const base = r.datos.curso;
const cuerpo = (extra) => ({
  titulo: base.titulo, slug: base.slug, descripcion_corta: '', descripcion: '', portada_url: null, docente: base.docente, nivel: base.nivel,
  horas: 1, estado: 'publicado', es_gratis: true, precio_usd_centavos: 0, precio_ars_centavos: 0, requiere_examen: false, nota_minima: 70, preguntas_por_examen: 10, ...extra,
});
r = await admin('PATCH', `/api/admin/cursos/${nuevo}`, cuerpo());
ok(r.status === 400, 'no publica un curso sin clases');
r = await admin('POST', `/api/admin/modulos/${base.modulos[0].id}/clases`, { titulo: 'Clase 1' });
const claseNueva = r.datos.id;
r = await admin('PATCH', `/api/admin/clases/${claseNueva}`, { titulo: 'Clase 1', youtube: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=10s', duracion_min: 5, material: '', transcripcion: '', resumen: '' });
ok(r.datos.youtube_id === 'aqz-KE-bpKQ', 'saca el id del enlace de YouTube');
r = await admin('PATCH', `/api/admin/cursos/${nuevo}`, cuerpo({ es_gratis: false }));
ok(r.status === 400, 'no publica un curso pago sin precio');
r = await admin('PATCH', `/api/admin/cursos/${nuevo}`, cuerpo({ es_gratis: false, precio_ars_centavos: 8_000_000, precio_lista_ars_centavos: 6_000_000 }));
ok(r.status === 400, 'el precio de antes tiene que ser mayor que el que se cobra');
r = await admin('PATCH', `/api/admin/cursos/${nuevo}`, cuerpo({ es_gratis: false, precio_ars_centavos: 8_000_000, precio_lista_ars_centavos: 12_000_000, cuotas_sin_interes: 3 }));
ok(r.status === 200, 'publica un curso con descuento y cuotas sin interés');
r = await anonimo('GET', `/api/cursos/${base.slug}`);
ok(r.datos.curso?.precio_lista_ars_centavos === 12_000_000 && r.datos.curso?.cuotas_sin_interes === 3 && r.datos.curso?.precio_ars_centavos === 8_000_000, 'el detalle público trae el precio de antes y las cuotas');
r = await admin('PATCH', `/api/admin/cursos/${nuevo}`, cuerpo());
ok(r.status === 200, 'publica el curso completo');
r = await admin('DELETE', `/api/admin/cursos/${nuevo}`);
ok(r.status === 200, 'borra un curso sin alumnos');
r = await admin('DELETE', `/api/admin/cursos/${cursoPago.id}`);
ok(r.status === 409, 'no borra un curso con alumnos y pagos');
r = await admin('GET', '/api/admin/certificados');
const cert = r.datos.certificados.find((c) => c.codigo === codigo);
r = await admin('PATCH', `/api/admin/certificados/${cert.id}`, { revocado: true, motivo: 'Prueba automática' });
r = await anonimo('GET', `/api/verificar/${codigo}`);
ok(r.datos.estado === 'revocado', 'un certificado revocado deja de validar');
await admin('PATCH', `/api/admin/certificados/${cert.id}`, { revocado: false });

console.log('Curso en vivo');
r = await admin('POST', '/api/admin/cursos', { titulo: `En vivo ${sello}` });
const vivoId = r.datos.id;
r = await admin('GET', `/api/admin/cursos/${vivoId}`);
const vb = r.datos.curso;
const encA = vb.modulos[0].id;
r = await admin('POST', `/api/admin/cursos/${vivoId}/modulos`, { titulo: 'Encuentro 2' });
const encB = r.datos.id;
await admin('POST', `/api/admin/modulos/${encA}/clases`, { titulo: 'Tema 1' });
r = await admin('PATCH', `/api/admin/modulos/${encA}`, { inicio: '2030-01-10T18:00:00.000Z', fin: '2030-01-10T17:00:00.000Z' });
ok(r.status === 400, 'el fin del encuentro tiene que ser después del inicio');
r = await admin('PATCH', `/api/admin/modulos/${encA}`, { inicio: '2030-01-10T18:00:00.000Z', fin: '2030-01-10T20:30:00.000Z', temas: 'Tema uno\nTema dos' });
ok(r.status === 200, 'guarda fecha, hora y temas del encuentro');
r = await admin('PATCH', `/api/admin/cursos/${vivoId}`, {
  titulo: vb.titulo, slug: vb.slug, descripcion_corta: '', descripcion: '', portada_url: null, docente: vb.docente, nivel: vb.nivel, horas: 5,
  estado: 'publicado', es_gratis: true, precio_usd_centavos: 0, precio_ars_centavos: 0, requiere_examen: false, nota_minima: 70, preguntas_por_examen: 10,
  modalidad: 'en_vivo', fechas_texto: '10 y 11 de enero',
});
ok(r.status === 200, 'publica el curso en vivo');
r = await alumna('POST', `/api/cursos/${vb.slug}/inscribirme`);
ok(r.status === 200, 'inscripción al curso en vivo');
r = await alumna('GET', `/api/aprender/${vb.slug}`);
ok(r.datos.curso.modulos[0].temas === 'Tema uno\nTema dos' && r.datos.asistencias.length === 0, 'el aula trae los temas del encuentro y la asistencia');
r = await admin('POST', `/api/admin/modulos/${encA}/vivo`, { abierto: false });
const codigoVivo = r.datos.codigo;
ok(/^[A-Z2-9]{6}$/.test(codigoVivo ?? ''), 'genera el código del encuentro');
r = await alumna('POST', `/api/vivo/${codigoVivo.toLowerCase()}`);
ok(r.status === 200 && r.datos.presente === false, 'con la asistencia cerrada, el código no da el presente');
r = await otra('POST', `/api/vivo/${codigoVivo}`);
ok(r.status === 403, 'quien no está inscripto no da el presente');
r = await alumna('POST', '/api/vivo/ZZZZZZ');
ok(r.status === 404, 'un código inexistente da error');
r = await admin('POST', `/api/admin/modulos/${encA}/vivo`, { abierto: true });
r = await admin('POST', `/api/admin/modulos/${encA}/consignas`, { tipo: 'opcion', enunciado: '¿Usás IA hoy?', opciones: ['Sí', 'No'] });
const consignaId = r.datos.id;
r = await alumna('POST', `/api/vivo/${codigoVivo}`);
ok(r.datos.presente === true && r.datos.consigna?.id === consignaId, 'al escanear da el presente y ve la consigna abierta');
r = await alumna('POST', `/api/vivo/consignas/${consignaId}/responder`, { opcion: 7 });
ok(r.status === 400, 'rechaza una opción que no existe');
r = await alumna('POST', `/api/vivo/consignas/${consignaId}/responder`, { opcion: 0 });
ok(r.status === 200 && r.datos.certificado === null, 'responde la consigna; con un encuentro de dos, todavía sin certificado');
r = await alumna('GET', `/api/aprender/${vb.slug}/aportes`);
ok(r.datos.aportes.length === 1 && r.datos.aportes[0].opcion === 0, 'la respuesta queda en Mis aportes');
r = await admin('GET', `/api/admin/modulos/${encA}/vivo`);
ok(r.datos.alumnos.filter((a) => a.presente_desde).length === 1 && r.datos.consignas[0].respuestas.length === 1, 'el modo clase ve presentes y respuestas');
r = await admin('GET', `/api/admin/modulos/${encA}/qr.svg`);
ok(r.status === 200 && r.tipo.includes('svg'), 'dibuja el QR del encuentro');
r = await alumna('GET', `/api/admin/modulos/${encA}/qr.svg`);
ok(r.status === 403, 'el QR del panel es solo para administración');
r = await admin('POST', `/api/admin/modulos/${encA}/pasos`, { titulo: 'Crear el proyecto', pedido: 'Pedido de prueba', enlaces: [{ ia: 'claude', texto: 'Abrir en Claude', url: 'https://claude.ai/projects' }] });
const pasoA = r.datos.id;
r = await admin('POST', `/api/admin/modulos/${encA}/pasos`, { titulo: 'Pedir por objetivo' });
const pasoB = r.datos.id;
r = await admin('POST', `/api/admin/modulos/${encA}/pasos`, { titulo: 'Enlace raro', enlaces: [{ ia: 'otro', texto: 'x', url: 'javascript:alert(1)' }] });
ok(r.status === 400, 'los botones de los pasos solo aceptan enlaces https');
r = await alumna('POST', `/api/admin/modulos/${encA}/pasos`, { titulo: 'Paso ajeno' });
ok(r.status === 403, 'cargar pasos es solo para administración');
r = await admin('POST', `/api/admin/pasos/${pasoB}/mover`, { hacia: 'arriba' });
r = await admin('POST', `/api/admin/modulos/${encA}/paso-actual`, { paso_id: pasoA });
ok(r.status === 200, 'marca el paso que se está haciendo');
r = await admin('POST', `/api/admin/modulos/${encB}/paso-actual`, { paso_id: pasoA });
ok(r.status === 404, 'no marca un paso de otro encuentro');
r = await alumna('GET', `/api/aprender/${vb.slug}/pasos`);
ok(r.datos.pasos.map((p) => p.titulo).join('|') === 'Pedir por objetivo|Crear el proyecto' && r.datos.actuales[encA] === pasoA, 'el aula trae los pasos en orden y el actual');
r = await alumna('POST', `/api/vivo/${codigoVivo}`);
ok(r.datos.pasos.length === 2 && r.datos.paso_actual === pasoA && r.datos.pasos[1].enlaces[0].ia === 'claude', 'la página del QR trae los pasos y el actual');
r = await otra('GET', `/api/aprender/${vb.slug}/pasos`);
ok(r.status === 403, 'quien no está inscripto no ve los pasos');
r = await alumna('POST', `/api/pasos/${pasoA}/hecho`, { hecho: true });
ok(r.status === 200, 'la alumna marca «Lo hice»');
r = await otra('POST', `/api/pasos/${pasoA}/hecho`, { hecho: true });
ok(r.status === 403, 'quien no está inscripto no marca pasos');
r = await alumna('GET', `/api/aprender/${vb.slug}/pasos`);
ok(r.datos.hechos.length === 1 && r.datos.hechos[0] === pasoA, 'el aula recuerda los pasos hechos');
r = await alumna('POST', `/api/vivo/${codigoVivo}`);
ok(r.datos.hechos.includes(pasoA), 'la página del QR también');
r = await admin('GET', `/api/admin/modulos/${encA}/vivo`);
ok(r.datos.pasos.find((p) => p.id === pasoA)?.hechos === 1 && r.datos.pasos.find((p) => p.id === pasoB)?.hechos === 0, 'el modo clase cuenta cuántos lo hicieron');
r = await alumna('POST', `/api/pasos/${pasoA}/hecho`, { hecho: false });
r = await admin('GET', `/api/admin/modulos/${encA}/vivo`);
ok(r.datos.pasos.find((p) => p.id === pasoA)?.hechos === 0, 'desmarcar descuenta');
r = await admin('PATCH', `/api/admin/consignas/${consignaId}`, { abierta: false });
r = await alumna('POST', `/api/vivo/consignas/${consignaId}/responder`, { opcion: 1 });
ok(r.status === 409, 'una consigna cerrada no acepta respuestas');
r = await admin('GET', '/api/admin/usuarios');
const alumnaId = r.datos.usuarios.find((u) => u.email === email).id;
r = await admin('POST', `/api/admin/modulos/${encB}/asistencia`, { usuario_id: alumnaId, presente: true });
ok(Boolean(r.datos.certificado), 'con los dos encuentros cumplidos sale el certificado');
r = await alumna('GET', '/api/mis-cursos');
const miVivo = r.datos.cursos.find((c) => c.slug === vb.slug);
ok(miVivo?.encuentros === 2 && miVivo?.encuentros_cumplidos === 2, 'Mis cursos cuenta los encuentros');
r = await admin('POST', `/api/admin/modulos/${encB}/asistencia`, { usuario_id: alumnaId, presente: false });
ok(r.status === 409, 'no saca la asistencia con el certificado emitido');

console.log('Nivelación');
r = await alumna('GET', `/api/aprender/${vb.slug}/nivelacion`);
ok(r.status === 200 && r.datos.preguntas.length === 0 && r.datos.hasta === '2030-01-09', 'sin preguntas no hay test; se pide hasta el día anterior al primer encuentro');
r = await admin('POST', `/api/admin/cursos/${vivoId}/nivelacion`, { preguntas: [
  { enunciado: '¿A qué te dedicás?', opciones: ['Abogado independiente', 'Tribunales'], con_otro: true },
  { enunciado: '¿Qué IA usás?', opciones: ['ChatGPT', 'Claude', 'Gemini'], multiple: true },
] });
ok(r.status === 200, 'carga preguntas de perfil');
r = await alumna('GET', `/api/aprender/${vb.slug}/nivelacion`);
const [n1, n2] = r.datos.preguntas;
ok(r.datos.preguntas.length === 2 && n2.multiple === true && n1.con_otro === true && r.datos.respuestas === null, 'el alumno ve las preguntas');
r = await alumna('POST', `/api/aprender/${vb.slug}/nivelacion`, { respuestas: { [n1.id]: { opciones: [0] } } });
ok(r.status === 400, 'pide responder todas');
r = await alumna('POST', `/api/aprender/${vb.slug}/nivelacion`, { respuestas: { [n1.id]: { opciones: [0, 1] }, [n2.id]: { opciones: [1] } } });
ok(r.status === 400, 'una pregunta de una sola respuesta no acepta dos');
r = await alumna('POST', `/api/aprender/${vb.slug}/nivelacion`, { respuestas: { [n1.id]: { opciones: [], otro: '' }, [n2.id]: { opciones: [1] } } });
ok(r.status === 400, '«Otro» pide escribir cuál');
r = await alumna('POST', `/api/aprender/${vb.slug}/nivelacion`, { respuestas: { [n1.id]: { opciones: [], otro: 'Docente' }, [n2.id]: { opciones: [0, 1, 9] } } });
ok(r.status === 200, 'guarda las respuestas');
r = await alumna('GET', `/api/aprender/${vb.slug}`);
ok(r.datos.nivelacion?.respondido === true, 'el aula sabe que ya respondió');
r = await admin('GET', `/api/admin/cursos/${vivoId}/nivelacion`);
const resp = r.datos.respuestas[0]?.respuestas;
ok(r.datos.respuestas.length === 1 && resp[n1.id].otro === 'Docente' && JSON.stringify(resp[n2.id].opciones) === '[0,1]', 'el panel ve las respuestas, sin opciones inventadas');
ok(r.datos.inscriptos === 1, 'el panel cuenta los inscriptos');

console.log('Mailing');
r = await admin('GET', `/api/admin/mailing/destinatarios?publico=curso&curso_id=${vivoId}`);
ok(r.datos.total === 1, 'cuenta los inscriptos del curso');
r = await admin('GET', '/api/admin/mailing/destinatarios?publico=curso');
ok(r.status === 400, 'los inscriptos de un curso piden elegir el curso');
r = await alumna('POST', '/api/admin/mailing', { publico: 'registrados', asunto: 'Hola', texto: 'Un mensaje de prueba', prueba: false });
ok(r.status === 403, 'una alumna no manda mailings');
r = await admin('POST', '/api/admin/mailing', { publico: 'curso', curso_id: vivoId, asunto: `Mailing ${sello}`, texto: 'Mañana arrancamos el curso.', prueba: false });
ok(r.status === 200 && r.datos.total === 1, 'manda el mailing a los inscriptos');
await new Promise((res) => setTimeout(res, 800));
r = await anonimo('GET', '/api/dev/correos');
ok(r.datos.correos.some((c) => c.para === email && c.asunto === `Mailing ${sello}`), 'el correo le llega a la inscripta');
r = await admin('GET', '/api/admin/mailing/destinatarios?publico=registrados');
const antesBaja = r.datos.total;
await alumna('PATCH', '/api/auth/perfil', { nombre: 'Ana', apellido: 'Pérez Ñandú', novedades: false });
r = await admin('GET', '/api/admin/mailing/destinatarios?publico=registrados');
ok(r.datos.total === antesBaja - 1, 'quien pidió no recibir novedades queda afuera');
r = await admin('GET', `/api/admin/mailing/destinatarios?publico=curso&curso_id=${vivoId}`);
ok(r.datos.total === 1, 'los avisos del curso le siguen llegando');
r = await anonimo('POST', '/api/novedades/baja/00000000-0000-0000-0000-000000000000', {});
ok(r.status === 404, 'un enlace de baja inventado no sirve');

console.log('Mail de inscripción en vivo');
await otra('POST', `/api/cursos/${vb.slug}/inscribirme`);
r = await anonimo('GET', '/api/dev/correos');
const conf = r.datos.correos.find((c) => c.para === `otra-${sello}@prueba.test` && c.asunto.startsWith('Inscripción confirmada'));
ok(Boolean(conf) && conf.html.includes('enlace de Zoom') && conf.html.includes('test de nivelación') && conf.html.includes('miércoles 9 de enero') && conf.enlace.endsWith('/nivelacion'),
  'confirma la inscripción, avisa del Zoom e invita al test con la fecha');

if (process.env.PRUEBA_DATABASE_URL) {
  console.log('Recordatorio diario del test');
  const { default: pg } = await import('pg');
  const db = new pg.Client({ connectionString: process.env.PRUEBA_DATABASE_URL });
  await db.connect();
  const correoOtra = `otra-${sello}@prueba.test`;
  const recordatorios = async () => (await anonimo('GET', '/api/dev/correos')).datos.correos
    .filter((c) => c.para === correoOtra && c.asunto.includes('test de nivelación'));
  await anonimo('POST', '/api/dev/recordar-nivelacion');
  ok((await recordatorios()).length === 0, 'no le recuerda el test a quien se inscribió hoy');
  await db.query(`update inscripciones set created_at = now() - interval '2 days'
                   where usuario_id = (select id from usuarios where email = $1) and curso_id = $2`, [correoOtra, vb.id]);
  await anonimo('POST', '/api/dev/recordar-nivelacion');
  const rec = await recordatorios();
  ok(rec.length === 1 && rec[0].enlace.endsWith('/nivelacion') && rec[0].html.includes('miércoles 9 de enero'),
    'al día siguiente le recuerda el test, con la fecha límite');
  await anonimo('POST', '/api/dev/recordar-nivelacion');
  ok((await recordatorios()).length === 1, 'no repite el recordatorio el mismo día');
  await db.query(`update inscripciones set nivelacion_recordado_el = null
                   where usuario_id = (select id from usuarios where email = $1) and curso_id = $2`, [correoOtra, vb.id]);
  await db.query(`insert into nivelaciones (usuario_id, curso_id, respuestas)
                  select id, $2, '{}'::jsonb from usuarios where email = $1`, [correoOtra, vb.id]);
  await anonimo('POST', '/api/dev/recordar-nivelacion');
  ok((await recordatorios()).length === 1, 'no le escribe a quien ya respondió');

  console.log('Recordatorio de pago con transferencia');
  r = await anonimo('GET', '/api/auth/yo');
  ok(r.datos.capacidades.transferencia?.alias === 'dr.marcorossi' && r.datos.capacidades.transferencia?.cvu.length === 22, 'la página del curso recibe el alias y el CVU');
  const pagadora = cliente();
  const correoPagadora = `pagadora-${sello}@prueba.test`;
  await pagadora('POST', '/api/auth/registro', { email: correoPagadora, nombre: 'Paga', apellido: 'Dora', password: 'clave-segura-4' });
  await db.query('update cursos set es_gratis = false, precio_ars_centavos = 8000000 where id = $1', [vb.id]);
  await db.query(`insert into pagos (usuario_id, curso_id, proveedor, moneda, monto_centavos, created_at)
                  select id, $2, 'mercadopago', 'ARS', 8000000, now() - interval '2 days' from usuarios where email = $1`, [correoPagadora, vb.id]);
  const avisosPago = async () => (await anonimo('GET', '/api/dev/correos')).datos.correos
    .filter((c) => c.para === correoPagadora && c.asunto.includes('todavía no está confirmado'));
  await anonimo('POST', '/api/dev/recordar-pago');
  const ap = await avisosPago();
  ok(ap.length === 1 && ap[0].html.includes('dr.marcorossi') && ap[0].html.includes('0000170600027112124123')
    && ap[0].html.includes('381 300-7791') && ap[0].enlace.startsWith('https://wa.me/5493813007791?text='),
    'a quien no terminó de pagar le ofrece transferir y mandar el comprobante por WhatsApp');
  await anonimo('POST', '/api/dev/recordar-pago');
  ok((await avisosPago()).length === 1, 'no repite el recordatorio de pago el mismo día');
  await db.query(`delete from recordatorios_pago where usuario_id = (select id from usuarios where email = $1)`, [correoPagadora]);
  await db.query(`insert into inscripciones (usuario_id, curso_id, origen) select id, $2, 'admin' from usuarios where email = $1`, [correoPagadora, vb.id]);
  await anonimo('POST', '/api/dev/recordar-pago');
  ok((await avisosPago()).length === 1, 'no le escribe a quien ya quedó inscripto');
  await db.query('update cursos set es_gratis = true, precio_ars_centavos = 0 where id = $1', [vb.id]);
  await db.end();
}

console.log('Videos y archivos propios');
// Una tercera cuenta, sin ninguna inscripción, para probar que no ve lo ajeno.
const ajena = cliente();
await ajena('POST', '/api/auth/registro', { email: `ajena-${sello}@prueba.test`, nombre: 'Ajena', apellido: 'Sin Curso', password: 'clave-segura-3' });
const claseVideo = clasesGratis[0].id;
const contenido = Buffer.from(`apunte de prueba ${sello}\n`);
r = await admin('POST', '/api/admin/archivos', { tipo: 'adjunto', clase_id: claseVideo, nombre: 'apunte.txt', bytes: contenido.length });
const adjunto = r.datos.archivo?.id;
r = await admin('PUT', `/api/admin/archivos/${adjunto}/parte?desde=0`, contenido);
ok(r.status === 200 && r.datos.archivo?.estado === 'listo', 'el administrador sube un adjunto');
r = await alumna('PUT', `/api/admin/archivos/${adjunto}/parte?desde=0`, contenido);
ok(r.status === 403, 'una alumna no puede subir archivos');
r = await anonimo('GET', `/api/archivos/${adjunto}`);
ok(r.status === 404, 'el adjunto no se descarga sin sesión');
r = await ajena('GET', `/api/archivos/${adjunto}`);
ok(r.status === 404, 'el adjunto no se descarga sin estar inscripta');
r = await alumna('GET', `/api/archivos/${adjunto}`);
ok(r.status === 200 && Buffer.compare(r.datos, contenido) === 0, 'la inscripta descarga el adjunto completo');
r = await admin('POST', '/api/admin/archivos', { tipo: 'adjunto', clase_id: claseVideo, nombre: 'programa.exe', bytes: 10 });
ok(r.status === 400, 'no acepta tipos de archivo peligrosos');
r = await anonimo('GET', '/api/archivos/..%2F..%2Fetc%2Fpasswd');
ok(r.status === 404 || r.status === 400, 'no deja leer archivos fuera de la carpeta');

if (process.env.PRUEBA_DATABASE_URL) {
  // El video se carga directo (sin ffmpeg): lo que se prueba acá es quién lo puede ver.
  const { default: pg } = await import('pg');
  const db = new pg.Client({ connectionString: process.env.PRUEBA_DATABASE_URL });
  await db.connect();
  const { writeFile } = await import('node:fs/promises');
  const pathMod = await import('node:path');
  const bytesVideo = Buffer.alloc(4096, 7);
  const { rows: [v] } = await db.query(
    `insert into archivos (tipo, curso_id, clase_id, nombre, mime, bytes, estado)
     select 'video', curso_id, id, 'clase.mp4', 'video/mp4', $2, 'listo' from clases where id = $1 returning id`,
    [claseVideo, bytesVideo.length],
  );
  await writeFile(pathMod.join(process.env.PRUEBA_ARCHIVOS_DIR, `${v.id}.mp4`), bytesVideo);
  await db.query('update clases set video_id = $2 where id = $1', [claseVideo, v.id]);

  r = await anonimo('GET', `/api/archivos/${v.id}`);
  ok(r.status === 404, 'el video no se ve sin sesión');
  r = await ajena('GET', `/api/archivos/${v.id}`);
  ok(r.status === 404, 'el video no se ve sin estar inscripta');
  r = await alumna('GET', `/api/archivos/${v.id}`);
  ok(r.status === 200 && r.datos.length === bytesVideo.length, 'la inscripta ve el video');
  r = await alumna('GET', `/api/archivos/${v.id}`, undefined, { Range: 'bytes=100-199' });
  ok(r.status === 206 && r.datos.length === 100 && r.cabeceras.get('content-range') === `bytes 100-199/${bytesVideo.length}`, 'el video se puede adelantar (rangos)');
  r = await anonimo('GET', '/api/cursos/demo-prueba-digital');
  ok(!JSON.stringify(r.datos).includes(v.id), 'el detalle público no muestra el video de una clase común');

  await db.query('update clases set vista_previa = true where id = $1', [claseVideo]);
  r = await anonimo('GET', '/api/cursos/demo-prueba-digital');
  ok(JSON.stringify(r.datos).includes(v.id), 'la clase de muestra aparece en el detalle público');
  r = await anonimo('GET', `/api/archivos/${v.id}`);
  ok(r.status === 200, 'el video de una clase de muestra se ve sin cuenta');
  r = await anonimo('GET', `/api/archivos/${adjunto}`);
  ok(r.status === 404, 'el adjunto de una clase de muestra sigue siendo solo para inscriptos');
  await db.query('update cursos set estado = $2 where id = (select curso_id from clases where id = $1)', [claseVideo, 'borrador']);
  r = await anonimo('GET', `/api/archivos/${v.id}`);
  ok(r.status === 404, 'si el curso deja de estar publicado, la muestra deja de verse');
  await db.query('update cursos set estado = $2 where id = (select curso_id from clases where id = $1)', [claseVideo, 'publicado']);
  await db.query('update clases set vista_previa = false where id = $1', [claseVideo]);
  await db.end();
} else console.log('  · sin PRUEBA_DATABASE_URL: se saltean las pruebas del video (correlas con npm test)');

console.log('Apuntes, opiniones y búsqueda');
r = await alumna('POST', `/api/clases/${claseVideo}/apuntes`, { texto: 'Repasar esto', segundo: 42.7 });
const apunte = r.datos.apunte;
ok(r.status === 200 && apunte?.segundo === 42, 'la alumna guarda un apunte con el minuto');
r = await ajena('GET', `/api/clases/${claseVideo}/apuntes`);
ok(r.status === 403 || r.status === 404, 'sin inscripción no hay apuntes en esa clase');
r = await otra('GET', `/api/clases/${claseVideo}/apuntes`);
ok(r.status === 200 && r.datos.apuntes.length === 0, 'otra alumna no ve los apuntes ajenos');
await otra('DELETE', `/api/apuntes/${apunte.id}`);
r = await alumna('GET', `/api/clases/${claseVideo}/apuntes`);
ok(r.datos.apuntes.length === 1, 'otra alumna no puede borrar un apunte ajeno');
r = await otra('PUT', '/api/aprender/demo-prueba-digital/opinion', { estrellas: 1, texto: 'Sin ver nada' });
ok(r.status === 403, 'no se opina sin haber visto una clase');
r = await ajena('PUT', '/api/aprender/demo-prueba-digital/opinion', { estrellas: 1, texto: 'Ajena' });
ok(r.status === 403 || r.status === 404, 'no opina quien no está inscripta');
r = await alumna('PUT', '/api/aprender/demo-prueba-digital/opinion', { estrellas: 7, texto: '' });
ok(r.status === 400, 'las estrellas van de 1 a 5');
r = await alumna('PUT', '/api/aprender/demo-prueba-digital/opinion', { estrellas: 5, texto: 'Muy claro.' });
ok(r.status === 200, 'la alumna que cursó deja su opinión');
r = await anonimo('GET', '/api/cursos/demo-prueba-digital/opiniones');
ok(r.status === 200 && r.datos.cantidad >= 1 && !JSON.stringify(r.datos).includes(email), 'las opiniones son públicas sin exponer emails');
r = await anonimo('GET', '/api/aprender/demo-prueba-digital/buscar?q=clase');
ok(r.status === 401, 'la búsqueda dentro del curso exige sesión');
r = await ajena('GET', '/api/aprender/demo-prueba-digital/buscar?q=clase');
ok(r.status === 403, 'la búsqueda dentro del curso exige inscripción');
r = await alumna('GET', '/api/aprender/demo-prueba-digital/buscar?q=clase');
ok(r.status === 200 && Array.isArray(r.datos.resultados), 'la inscripta busca dentro del curso');

console.log('Costos y fuerza bruta');
r = await alumna('GET', '/api/admin/costos');
ok(r.status === 403, 'una alumna no ve los costos');
r = await admin('GET', '/api/admin/costos');
ok(r.status === 200 && typeof r.datos.costos?.total_usd_mes === 'number', 'el administrador ve los costos');
const atacante = cliente();
let ultimo = 0;
for (let i = 0; i < 9; i++) ultimo = (await atacante('POST', '/api/auth/ingresar', { email: `ajena-${sello}@prueba.test`, password: `mala-${i}` })).status;
ok(ultimo === 429, `muchas contraseñas erróneas seguidas frenan los intentos (${ultimo})`);
r = await atacante('POST', '/api/auth/ingresar', { email: `ajena-${sello}@prueba.test`, password: 'clave-segura-3' });
ok(r.status === 429, 'frenada, ni la contraseña correcta entra hasta que pase el tiempo');

console.log('Acceso de prueba por rol');
const demoAlumno = cliente();
r = await demoAlumno('POST', '/api/auth/demo', { rol: 'alumno' });
ok(r.status === 200 && r.datos.usuario.rol === 'alumno' && r.datos.usuario.email_verificado, 'entra como alumno sin contraseña');
r = await demoAlumno('GET', '/api/admin/cursos');
ok(r.status === 403, 'el alumno de prueba no entra al panel');
const demoAdmin = cliente();
r = await demoAdmin('POST', '/api/auth/demo', { rol: 'admin' });
ok(r.status === 200 && r.datos.usuario.rol === 'admin', 'entra como administrador sin contraseña');
r = await demoAdmin('GET', '/api/admin/usuarios');
const cuentaReal = r.datos.usuarios.find((u) => u.email === 'admin@cursos.test');
r = await demoAdmin('PATCH', `/api/admin/usuarios/${cuentaReal.id}`, { activo: false });
ok(r.status === 403, 'el administrador de prueba no puede deshabilitar cuentas');
r = await demoAdmin('POST', '/api/auth/password', { actual: 'x', nueva: 'otra-clave-123' });
ok(r.status === 403, 'las cuentas de prueba no cambian su contraseña');
r = await cliente()('POST', '/api/auth/demo', { rol: 'superusuario' });
ok(r.status === 400, 'no acepta roles inventados');

console.log('Seguridad');
r = await fetch(BASE + '/api/auth/salir', { method: 'POST', headers: { Origin: 'https://sitio-ajeno.example' } });
ok(r.status === 403, 'rechaza pedidos que vienen de otro sitio');
r = await alumna('POST', '/api/auth/salir');
r = await alumna('GET', '/api/mis-cursos');
ok(r.status === 401, 'después de salir la sesión no sirve');

console.log(fallas ? `\n${fallas} prueba(s) fallaron` : '\nTodo en orden');
process.exit(fallas ? 1 : 0);

// Prueba de punta a punta contra el servidor local (npm run dev tiene que estar corriendo).
//   npm run test:e2e
// Recorre: registro → verificación de email → curso gratis → avance → certificado → verificación pública
//          → curso pago (pago simulado) → examen → certificado con nota → permisos y panel de administración.

const BASE = process.env.API_URL || 'http://127.0.0.1:3170';
let fallas = 0;

function cliente() {
  let cookie = '';
  return async (metodo, camino, body) => {
    const r = await fetch(BASE + camino, {
      method: metodo,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const puesta = r.headers.get('set-cookie');
    if (puesta) cookie = puesta.split(';')[0];
    const tipo = r.headers.get('content-type') || '';
    const datos = tipo.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer());
    return { status: r.status, datos, tipo };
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
r = await alumna('POST', '/api/cursos/demo-prueba-digital/inscribirme');
ok(r.status === 403 && r.datos.codigo === 'email_sin_verificar', 'sin verificar el email no puede inscribirse');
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

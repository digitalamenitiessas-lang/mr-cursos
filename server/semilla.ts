// Datos de ejemplo para la etapa de pruebas: solo se cargan con SEMBRAR_DEMO=1 (npm run dev lo activa).
// No se pisan: si un curso de ejemplo ya existe, queda como está.
// Los cursos y sus textos son de relleno: sirven para recorrer la plataforma, no son contenido real del estudio.

import { q, q1 } from './db';

// Videos públicos de prueba de YouTube (cortos), solo para ver el reproductor funcionando.
const VIDEOS = ['aqz-KE-bpKQ', 'ScMzIvxBSi4', 'jNQXAC9IVRw'];

interface ClaseDemo { titulo: string; min: number; material: string; transcripcion: string }

async function crearCurso(
  datos: { slug: string; titulo: string; corta: string; descripcion: string; horas: number; gratis: boolean; usd?: number; ars?: number; examen: boolean },
  modulos: Array<{ titulo: string; clases: ClaseDemo[] }>,
  preguntas: Array<{ e: string; o: string[]; c: number; x: string }>,
) {
  if (await q1('select 1 from cursos where slug = $1', [datos.slug])) return;
  const curso = await q1(
    `insert into cursos (slug, titulo, descripcion_corta, descripcion, horas, estado, es_gratis, precio_usd_centavos, precio_ars_centavos,
                         requiere_examen, nota_minima, preguntas_por_examen, nivel)
     values ($1, $2, $3, $4, $5, 'publicado', $6, $7, $8, $9, 70, $10, 'Inicial') returning id`,
    [datos.slug, datos.titulo, datos.corta, datos.descripcion, datos.horas, datos.gratis, datos.usd ?? 0, datos.ars ?? 0, datos.examen, Math.max(1, preguntas.length)],
  );
  let v = 0;
  for (const [i, m] of modulos.entries()) {
    const modulo = await q1('insert into modulos (curso_id, titulo, orden) values ($1, $2, $3) returning id', [curso.id, m.titulo, i]);
    for (const [j, cl] of m.clases.entries()) {
      await q(
        `insert into clases (curso_id, modulo_id, titulo, orden, youtube_id, duracion_min, material, transcripcion)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [curso.id, modulo.id, cl.titulo, j, VIDEOS[v++ % VIDEOS.length], cl.min, cl.material, cl.transcripcion],
      );
    }
  }
  for (const p of preguntas) {
    await q('insert into preguntas (curso_id, enunciado, opciones, correcta, explicacion) values ($1, $2, $3, $4, $5)', [
      curso.id, p.e, JSON.stringify(p.o), p.c, p.x,
    ]);
  }
  console.log(`[semilla] curso de ejemplo creado: ${datos.slug}`);
}

export async function sembrarDemo() {
  await crearCurso(
    {
      slug: 'demo-prueba-digital',
      titulo: '[Demo] Prueba digital: cómo preservar evidencia',
      corta: 'Curso de ejemplo gratuito para recorrer la plataforma: clases, avance y certificado.',
      descripcion: 'Este es un curso de ejemplo cargado solo en el entorno de pruebas.\n\nSirve para recorrer el circuito completo de un curso gratuito sin examen: inscripción, clases, avance y certificado con QR.',
      horas: 2,
      gratis: true,
      examen: false,
    },
    [
      {
        titulo: 'Conceptos básicos',
        clases: [
          { titulo: 'Qué es la evidencia digital', min: 10, material: 'Texto de ejemplo: la evidencia digital es cualquier información con valor probatorio guardada o transmitida en formato digital.', transcripcion: 'Transcripción de ejemplo. En esta clase vemos qué se entiende por evidencia digital: mensajes, correos, capturas de pantalla, publicaciones y archivos. Lo central es que la evidencia digital es frágil: se puede modificar o borrar con facilidad, por eso hay que preservarla cuanto antes.' },
          { titulo: 'Por qué una captura sola no alcanza', min: 8, material: 'Texto de ejemplo: una captura de pantalla no demuestra por sí sola de dónde salió ni cuándo se tomó.', transcripcion: 'Transcripción de ejemplo. Una captura de pantalla es una imagen: no conserva los metadatos del contenido original ni prueba su origen. Para darle fuerza hay que acompañarla con otros elementos, como el sellado de tiempo y la huella digital del archivo.' },
        ],
      },
    ],
    [],
  );

  await crearCurso(
    {
      slug: 'demo-ia-para-abogados',
      titulo: '[Demo] Inteligencia artificial para abogados',
      corta: 'Curso de ejemplo pago con examen final, para probar pagos, examen y certificado.',
      descripcion: 'Este es un curso de ejemplo cargado solo en el entorno de pruebas.\n\nSirve para recorrer el circuito de un curso pago: compra, clases, examen final y certificado con calificación.',
      horas: 6,
      gratis: false,
      usd: 4900,
      ars: 6500000,
      examen: true,
    },
    [
      {
        titulo: 'Fundamentos',
        clases: [
          { titulo: 'Qué es un modelo de lenguaje', min: 12, material: 'Texto de ejemplo: un modelo de lenguaje predice la continuación más probable de un texto.', transcripcion: 'Transcripción de ejemplo. Un modelo de lenguaje es un sistema entrenado con grandes cantidades de texto que predice qué palabra sigue. No consulta una base de datos de verdades: genera texto verosímil. Por eso puede equivocarse con total seguridad, lo que se llama alucinación.' },
          { titulo: 'Riesgos: alucinaciones y confidencialidad', min: 15, material: 'Texto de ejemplo: nunca cargar datos de clientes en herramientas sin revisar sus condiciones.', transcripcion: 'Transcripción de ejemplo. Los dos riesgos principales para un abogado son las alucinaciones, es decir citas o fallos inventados, y la confidencialidad: lo que se escribe en una herramienta puede quedar guardado. La regla es verificar toda cita contra la fuente y no cargar datos identificables de clientes.' },
        ],
      },
      {
        titulo: 'Uso profesional',
        clases: [
          { titulo: 'Cómo pedirle bien a la IA', min: 14, material: 'Texto de ejemplo: contexto, tarea, formato y criterio de revisión.', transcripcion: 'Transcripción de ejemplo. Un buen pedido tiene cuatro partes: el contexto del caso sin datos identificables, la tarea concreta, el formato de salida y el criterio con el que se va a revisar. Cuanto más preciso el pedido, menos correcciones después.' },
        ],
      },
    ],
    [
      { e: '¿Qué hace, en esencia, un modelo de lenguaje?', o: ['Consulta una base de datos de leyes vigentes', 'Predice la continuación más probable de un texto', 'Busca fallos en internet en tiempo real', 'Razona como un juez a partir de principios'], c: 1, x: 'Genera texto verosímil prediciendo qué sigue; no consulta una base de verdades.' },
      { e: '¿A qué se llama «alucinación»?', o: ['A un error de tipeo del usuario', 'A una respuesta lenta del sistema', 'A información inventada presentada con seguridad', 'A una respuesta demasiado corta'], c: 2, x: 'El modelo puede inventar citas o fallos y presentarlos como ciertos.' },
      { e: '¿Qué hay que hacer con una cita que entrega la IA?', o: ['Verificarla contra la fuente', 'Usarla si suena razonable', 'Pedirle a la IA que la confirme', 'Descartarla siempre'], c: 0, x: 'Toda cita se verifica contra la fuente original.' },
      { e: '¿Qué dato no hay que cargar en una herramienta sin revisar sus condiciones?', o: ['El tema general de la consulta', 'El formato de salida deseado', 'La rama del derecho', 'Datos identificables de clientes'], c: 3, x: 'Por confidencialidad: lo escrito puede quedar guardado.' },
    ],
  );
}

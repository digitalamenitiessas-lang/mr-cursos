// Test de nivelación: datos que usan el aula, el panel y el mail de inscripción.

import { q1 } from './db';

/** Último día para responder (AAAA-MM-DD, hora argentina): el anterior al primer encuentro. */
export async function hastaNivelacion(cursoId: string): Promise<string | null> {
  const r = await q1(
    `select to_char((min(inicio) at time zone 'America/Argentina/Buenos_Aires')::date - 1, 'YYYY-MM-DD') as hasta
       from modulos where curso_id = $1 and inicio is not null`,
    [cursoId],
  );
  return r?.hasta ?? null;
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «el miércoles 16 de diciembre». */
export function diaLargo(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number);
  const dia = new Date(Date.UTC(a!, m! - 1, d!)).getUTCDay();
  return `el ${DIAS[dia]} ${d} de ${MESES[m! - 1]}`;
}

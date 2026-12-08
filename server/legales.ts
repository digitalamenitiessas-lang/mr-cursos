// Botón de arrepentimiento: art. 34 de la Ley 24.240 y Res. SCI 424/2020. El pedido no exige cuenta,
// se registra con un código y llega por mail a quien lo pidió y a administración.

import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { ruta, type Ctx } from './http';
import { q, q1 } from './db';
import { correoArrepentimiento, correoArrepentimientoAdmin } from './correo';

const esquema = z.object({
  nombre: z.string().trim().min(2, 'Completá tu nombre.').max(120),
  email: z.string().trim().toLowerCase().email('El email no es válido.').max(200),
  dni: z.string().trim().max(20).optional(),
  curso: z.string().trim().min(2, 'Indicá qué curso compraste.').max(200),
  detalle: z.string().trim().max(2000).optional(),
});

ruta('POST', '/api/arrepentimiento', { limite: { max: 5, ventanaSeg: 3600 } }, async (c: Ctx) => {
  const d = esquema.parse(c.body);
  const codigo = `ARR-${randomBytes(4).toString('hex').toUpperCase()}`;
  await q1(
    `insert into arrepentimientos (codigo, nombre, email, dni, curso, detalle, usuario_id, ip) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [codigo, d.nombre, d.email, d.dni || null, d.curso, d.detalle || null, c.usuario?.id ?? null, c.ip],
  );
  await correoArrepentimiento(d.email, d.nombre, codigo, d.curso);
  const admins = await q(`select email from usuarios where rol = 'admin' and activo`);
  for (const a of admins) await correoArrepentimientoAdmin(a.email, { codigo, ...d });
  return { codigo };
});

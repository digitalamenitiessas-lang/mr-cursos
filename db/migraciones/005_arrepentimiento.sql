-- Botón de arrepentimiento (art. 34 Ley 24.240 y Res. SCI 424/2020): cada pedido queda registrado con su código.
create table if not exists arrepentimientos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nombre text not null,
  email text not null,
  dni text,
  curso text not null,
  detalle text,
  usuario_id uuid references usuarios(id) on delete set null,
  ip text,
  estado text not null default 'recibido' check (estado in ('recibido', 'reintegrado', 'rechazado')),
  created_at timestamptz not null default now()
);

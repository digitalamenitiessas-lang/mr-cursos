-- Paso a paso de cada encuentro en vivo: qué hacemos, botones que abren cada IA (Claude, ChatGPT, Gemini)
-- en la pantalla justa, el pedido para copiar y la guía del estudio. El docente marca en Modo clase cuál se
-- está haciendo (modulos.paso_actual) y a los alumnos se les resalta en el aula y en la página del QR.
create table if not exists pasos (
  id uuid primary key default gen_random_uuid(),
  modulo_id uuid not null references modulos(id) on delete cascade,
  curso_id uuid not null references cursos(id) on delete cascade,
  orden integer not null default 0,
  titulo text not null,
  texto text not null default '',
  pedido text not null default '',
  enlaces jsonb not null default '[]',
  guia_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pasos_modulo on pasos (modulo_id, orden);

alter table modulos add column if not exists paso_actual uuid references pasos(id) on delete set null;

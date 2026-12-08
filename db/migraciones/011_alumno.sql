-- Experiencia del alumno: clase de muestra, opiniones, apuntes y recordatorio para retomar.
alter table clases add column if not exists vista_previa boolean not null default false;

create table if not exists opiniones (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  curso_id uuid not null references cursos(id) on delete cascade,
  estrellas integer not null check (estrellas between 1 and 5),
  texto text not null default '',
  oculta boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (usuario_id, curso_id)
);
create index if not exists opiniones_curso on opiniones (curso_id, created_at desc);

create table if not exists apuntes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  clase_id uuid not null references clases(id) on delete cascade,
  segundo integer,
  texto text not null,
  created_at timestamptz not null default now()
);
create index if not exists apuntes_usuario_clase on apuntes (usuario_id, clase_id, segundo);

alter table inscripciones add column if not exists recordado_at timestamptz;
alter table usuarios add column if not exists sin_recordatorios boolean not null default false;

-- Campus: transcripción automática, subtítulos, capítulos, versión liviana, posición de cada alumno,
-- preguntas por clase, módulos por fecha y avisos a los inscriptos.

alter table archivos add column if not exists transcripcion_estado text
  check (transcripcion_estado in ('pendiente', 'procesando', 'listo', 'error', 'sin_clave'));
alter table archivos add column if not exists subtitulos boolean not null default false;
alter table archivos add column if not exists liviano boolean not null default false;

alter table clases add column if not exists capitulos jsonb not null default '[]';
alter table clases add column if not exists transcripcion_auto boolean not null default false;

alter table modulos add column if not exists disponible_desde timestamptz;

create table if not exists posiciones (
  usuario_id uuid not null references usuarios(id) on delete cascade,
  clase_id uuid not null references clases(id) on delete cascade,
  segundos integer not null default 0,
  duracion integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (usuario_id, clase_id)
);
create index if not exists posiciones_usuario on posiciones (usuario_id, updated_at desc);

create table if not exists preguntas_clase (
  id uuid primary key default gen_random_uuid(),
  clase_id uuid not null references clases(id) on delete cascade,
  curso_id uuid not null references cursos(id) on delete cascade,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  texto text not null,
  respuesta text,
  respondida_por uuid references usuarios(id) on delete set null,
  respondida_at timestamptz,
  oculta boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists preguntas_clase_clase on preguntas_clase (clase_id, created_at);
create index if not exists preguntas_clase_pendientes on preguntas_clase (created_at) where respuesta is null and not oculta;

create table if not exists avisos (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references cursos(id) on delete cascade,
  titulo text not null,
  texto text not null,
  enviados integer not null default 0,
  autor_id uuid references usuarios(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists avisos_curso on avisos (curso_id, created_at desc);

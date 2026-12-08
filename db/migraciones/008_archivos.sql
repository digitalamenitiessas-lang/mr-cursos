-- Videos y archivos de las clases guardados en el servidor (en lugar de YouTube).
-- Los bytes viven en disco (ARCHIVOS_DIR); acá, los datos y el estado de cada subida.
create table if not exists archivos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('video', 'adjunto')),
  curso_id uuid not null references cursos(id) on delete cascade,
  clase_id uuid references clases(id) on delete cascade,
  nombre text not null,
  mime text not null default 'application/octet-stream',
  bytes bigint not null check (bytes > 0),
  recibidos bigint not null default 0,
  estado text not null default 'subiendo' check (estado in ('subiendo', 'procesando', 'listo', 'error')),
  duracion_seg integer,
  error text,
  subido_por uuid references usuarios(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists archivos_clase on archivos (clase_id);
create index if not exists archivos_curso on archivos (curso_id);
alter table clases add column if not exists video_id uuid references archivos(id) on delete set null;

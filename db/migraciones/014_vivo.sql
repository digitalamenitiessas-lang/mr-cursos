-- Cursos en vivo: cada módulo es un encuentro (fecha, hora y temas), con asistencia por QR,
-- consignas para participar en clase y lo que responde cada alumno («Mis aportes»).
-- También: test de nivelación y mailing desde el panel.

alter table modulos add column if not exists inicio timestamptz;
alter table modulos add column if not exists fin timestamptz;
-- Qué se va a ver, un tema por línea. Libre: no ata a títulos de clases.
alter table modulos add column if not exists temas text not null default '';
-- Código corto del QR de la clase (uno por encuentro) y si está recibiendo asistencia y respuestas.
alter table modulos add column if not exists codigo_vivo text unique;
alter table modulos add column if not exists vivo_abierto boolean not null default false;

create table if not exists asistencias (
  usuario_id uuid not null references usuarios(id) on delete cascade,
  modulo_id uuid not null references modulos(id) on delete cascade,
  curso_id uuid not null references cursos(id) on delete cascade,
  -- 'qr' (escaneó en clase) o 'manual' (la cargó la administración).
  origen text not null default 'qr' check (origen in ('qr', 'manual')),
  created_at timestamptz not null default now(),
  primary key (usuario_id, modulo_id)
);
create index if not exists asistencias_curso on asistencias (curso_id);

create table if not exists consignas (
  id uuid primary key default gen_random_uuid(),
  modulo_id uuid not null references modulos(id) on delete cascade,
  curso_id uuid not null references cursos(id) on delete cascade,
  tipo text not null check (tipo in ('texto', 'opcion')),
  enunciado text not null,
  opciones jsonb not null default '[]',
  abierta boolean not null default true,
  created_at timestamptz not null default now(),
  cerrada_at timestamptz
);
create index if not exists consignas_modulo on consignas (modulo_id, created_at);

create table if not exists aportes (
  consigna_id uuid not null references consignas(id) on delete cascade,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  texto text not null default '',
  opcion integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (consigna_id, usuario_id)
);

-- Test de nivelación: preguntas de perfil (a qué se dedica, qué IA usa, para qué), sin respuestas correctas.
-- Sirve para preparar los encuentros en vivo; no cuenta para el certificado.
create table if not exists nivelacion_preguntas (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references cursos(id) on delete cascade,
  enunciado text not null,
  opciones jsonb not null,
  multiple boolean not null default false,   -- admite varias opciones
  con_otro boolean not null default false,   -- suma «Otro» con un texto libre
  activa boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists nivelacion_preguntas_curso on nivelacion_preguntas (curso_id);

-- respuestas: { "<pregunta_id>": { "opciones": [0, 2], "otro": "texto" | null } }
create table if not exists nivelaciones (
  usuario_id uuid not null references usuarios(id) on delete cascade,
  curso_id uuid not null references cursos(id) on delete cascade,
  respuestas jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (usuario_id, curso_id)
);

-- Mailing: quién pidió no recibir novedades y qué se mandó.
alter table usuarios add column if not exists sin_novedades boolean not null default false;
-- Va en el enlace «No quiero recibir más novedades» de cada mailing.
alter table usuarios add column if not exists token_baja uuid not null default gen_random_uuid();

create table if not exists mailings (
  id uuid primary key default gen_random_uuid(),
  publico text not null,
  curso_id uuid references cursos(id) on delete set null,
  asunto text not null,
  texto text not null,
  total integer not null default 0,
  enviados integer not null default 0,
  terminado boolean not null default false,
  autor_id uuid references usuarios(id) on delete set null,
  created_at timestamptz not null default now()
);

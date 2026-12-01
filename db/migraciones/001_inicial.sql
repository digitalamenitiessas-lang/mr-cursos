-- Plataforma de cursos del Estudio Marco Rossi: esquema inicial.
create extension if not exists citext;
create extension if not exists pgcrypto;

create table usuarios (
  id uuid primary key default gen_random_uuid(),
  email citext not null unique,
  nombre text not null,
  apellido text not null,
  password_hash text not null,
  rol text not null default 'alumno' check (rol in ('alumno', 'admin')),
  pais text,
  email_verificado_at timestamptz,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create table sesiones (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  token_hash text not null unique,
  expira_at timestamptz not null,
  user_agent text,
  created_at timestamptz not null default now(),
  ultimo_uso_at timestamptz not null default now()
);
create index on sesiones (usuario_id);

create table tokens_email (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  tipo text not null check (tipo in ('verificar', 'recuperar')),
  token_hash text not null unique,
  expira_at timestamptz not null,
  usado_at timestamptz,
  created_at timestamptz not null default now()
);

create table cursos (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  titulo text not null,
  descripcion_corta text not null default '',
  descripcion text not null default '',
  portada_url text,
  docente text not null default 'Dr. Marco Rossi',
  nivel text not null default 'Inicial',
  horas integer not null default 0,
  estado text not null default 'borrador' check (estado in ('borrador', 'publicado')),
  es_gratis boolean not null default true,
  precio_usd_centavos integer not null default 0 check (precio_usd_centavos >= 0),
  precio_ars_centavos integer not null default 0 check (precio_ars_centavos >= 0),
  requiere_examen boolean not null default false,
  nota_minima integer not null default 70 check (nota_minima between 1 and 100),
  preguntas_por_examen integer not null default 10 check (preguntas_por_examen between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table modulos (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references cursos(id) on delete cascade,
  titulo text not null,
  orden integer not null default 0
);
create index on modulos (curso_id, orden);

create table clases (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references cursos(id) on delete cascade,
  modulo_id uuid not null references modulos(id) on delete cascade,
  titulo text not null,
  orden integer not null default 0,
  youtube_id text,
  duracion_min integer not null default 0,
  material text not null default '',
  transcripcion text not null default '',
  resumen text not null default ''
);
create index on clases (curso_id);
create index on clases (modulo_id, orden);

create table inscripciones (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  curso_id uuid not null references cursos(id) on delete restrict,
  origen text not null check (origen in ('gratis', 'stripe', 'mercadopago', 'simulado', 'admin')),
  estado text not null default 'activa' check (estado in ('activa', 'revocada')),
  created_at timestamptz not null default now(),
  unique (usuario_id, curso_id)
);

create table pagos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete restrict,
  curso_id uuid not null references cursos(id) on delete restrict,
  proveedor text not null check (proveedor in ('stripe', 'mercadopago', 'simulado')),
  moneda text not null check (moneda in ('USD', 'ARS')),
  monto_centavos integer not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado', 'reembolsado')),
  ref_externa text,           -- sesión de Stripe / preferencia de Mercado Pago
  pago_externo_id text,       -- payment_intent / id de pago
  detalle jsonb,
  created_at timestamptz not null default now(),
  aprobado_at timestamptz
);
create index on pagos (usuario_id);
create index on pagos (ref_externa);

-- Un evento de webhook se procesa una sola vez.
create table eventos_webhook (
  proveedor text not null,
  evento_id text not null,
  created_at timestamptz not null default now(),
  primary key (proveedor, evento_id)
);

create table progreso (
  usuario_id uuid not null references usuarios(id) on delete cascade,
  clase_id uuid not null references clases(id) on delete cascade,
  completada_at timestamptz not null default now(),
  primary key (usuario_id, clase_id)
);

create table preguntas (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references cursos(id) on delete cascade,
  enunciado text not null,
  opciones jsonb not null,     -- ["...", "...", ...]
  correcta integer not null,   -- índice dentro de opciones
  explicacion text not null default '',
  activa boolean not null default true,
  created_at timestamptz not null default now()
);
create index on preguntas (curso_id);

create table intentos_examen (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  curso_id uuid not null references cursos(id) on delete cascade,
  pregunta_ids jsonb not null,
  respuestas jsonb,
  nota integer,
  aprobado boolean,
  created_at timestamptz not null default now(),
  entregado_at timestamptz
);
create index on intentos_examen (usuario_id, curso_id);

create table certificados (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  usuario_id uuid not null references usuarios(id) on delete restrict,
  curso_id uuid not null references cursos(id) on delete restrict,
  nombre_alumno text not null,   -- foto del momento: no cambia si después cambia el perfil
  titulo_curso text not null,
  docente text not null,
  horas integer not null,
  nota integer,
  emitido_at timestamptz not null default now(),
  revocado_at timestamptz,
  motivo_revocacion text,
  unique (usuario_id, curso_id)
);

create table ia_uso (
  id bigserial primary key,
  usuario_id uuid references usuarios(id) on delete set null,
  uso text not null,
  modelo text,
  tokens_entrada integer,
  tokens_salida integer,
  costo_usd numeric(10, 6),
  created_at timestamptz not null default now()
);
create index on ia_uso (usuario_id, uso, created_at);

create table tutor_mensajes (
  id bigserial primary key,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  curso_id uuid not null references cursos(id) on delete cascade,
  rol text not null check (rol in ('user', 'assistant')),
  contenido text not null,
  created_at timestamptz not null default now()
);
create index on tutor_mensajes (usuario_id, curso_id, id);

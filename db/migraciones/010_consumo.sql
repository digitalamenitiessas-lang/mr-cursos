-- Consumo de servicios externos (para la pantalla «Costos» y los avisos de topes).
create table if not exists consumo (
  id bigserial primary key,
  servicio text not null,          -- groq_audio (segundos), resend (correos), ...
  unidades numeric not null,
  costo_usd numeric(10, 6),
  created_at timestamptz not null default now()
);
create index if not exists consumo_servicio_fecha on consumo (servicio, created_at);

-- Cada aviso se manda una vez por período (clave = qué y cuándo, ej. «r2-80:2026-12»).
create table if not exists alertas_costos (
  clave text primary key,
  enviada_at timestamptz not null default now()
);

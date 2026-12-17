-- Códigos de beca del sorteo (Marco, 16/12/2026). Cada código es de una persona y de un curso:
-- porcentaje 100 inscribe sin pagar; menos de 100 cobra monto_ars_centavos por Mercado Pago.
-- El código queda atado a la primera cuenta que lo usa y no sirve para otra.
create table if not exists codigos_beca (
  codigo text primary key,
  curso_id uuid not null references cursos(id) on delete restrict,
  porcentaje smallint not null check (porcentaje between 1 and 100),
  monto_ars_centavos integer not null default 0 check (monto_ars_centavos >= 0),
  titular text,                -- a quién se le dio (por ejemplo, el @ de Instagram)
  usuario_id uuid references usuarios(id) on delete restrict,
  usado_at timestamptz,
  vence_at timestamptz,
  created_at timestamptz not null default now(),
  check (porcentaje = 100 or monto_ars_centavos > 0)
);

alter table pagos add column if not exists codigo_beca text references codigos_beca(codigo);

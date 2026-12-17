-- Pedido de opinión por mail al terminar un curso (17/12/2026): uno por alumno y curso.
-- En vivo: dos horas después del último encuentro, a quien dio el presente al menos una vez.
-- Grabado: cuando sale el certificado. Solo si todavía no opinó.
create table if not exists pedidos_opinion (
  usuario_id uuid not null references usuarios(id) on delete cascade,
  curso_id uuid not null references cursos(id) on delete cascade,
  enviado_at timestamptz not null default now(),
  primary key (usuario_id, curso_id)
);

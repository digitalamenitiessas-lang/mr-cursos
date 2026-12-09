-- Recordatorio diario a quien empezó a pagar un curso en vivo y no terminó: último día (hora argentina) en que se le mandó.
create table recordatorios_pago (
  usuario_id uuid not null references usuarios(id) on delete cascade,
  curso_id uuid not null references cursos(id) on delete cascade,
  ultimo_el date not null,
  primary key (usuario_id, curso_id)
);

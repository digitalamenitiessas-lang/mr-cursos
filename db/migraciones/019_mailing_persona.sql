-- Mailing a una sola persona y a quienes se quitaron de la lista antes de enviar.
alter table mailings add column if not exists usuario_id uuid references usuarios(id) on delete set null;
alter table mailings add column if not exists excluidos integer not null default 0;

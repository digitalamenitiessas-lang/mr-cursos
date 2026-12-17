-- Código compartido (Marco, 16/12/2026): un mismo código sirve para cualquier cuenta, una vez por cuenta.
-- Lo usa el precio especial para quienes participaron del sorteo (SORTEO50).
alter table codigos_beca add column if not exists compartido boolean not null default false;

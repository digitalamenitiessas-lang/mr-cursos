-- Precio de lista (se muestra tachado, con el porcentaje de descuento) y cuotas sin interés de Mercado Pago.
alter table cursos add column if not exists precio_lista_ars_centavos integer not null default 0
  check (precio_lista_ars_centavos >= 0);
alter table cursos add column if not exists cuotas_sin_interes smallint not null default 0
  check (cuotas_sin_interes in (0, 3, 6, 9, 12));

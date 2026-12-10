-- Vencimiento del descuento: desde este momento se cobra el precio de lista (precio_lista_ars_centavos)
-- y deja de mostrarse el tachado. El precio vigente lo calcula el servidor (server/precios.ts).
alter table cursos add column if not exists descuento_hasta timestamptz;

-- Curso en vivo de diciembre: 33% off hasta el 15/12/2026 inclusive (Marco, 10/12/2026).
update cursos set descuento_hasta = '2026-12-16 00:00:00-03'
 where slug = 'ia-para-abogados-en-vivo' and descuento_hasta is null;

-- Pago por transferencia (alias o CVU): el administrador da el acceso a mano y anota el monto,
-- para que cuente en los ingresos y en la planilla de inscriptos igual que los pagos en línea.
alter table pagos drop constraint if exists pagos_proveedor_check;
alter table pagos add constraint pagos_proveedor_check
  check (proveedor in ('stripe', 'mercadopago', 'simulado', 'transferencia'));

alter table inscripciones drop constraint if exists inscripciones_origen_check;
alter table inscripciones add constraint inscripciones_origen_check
  check (origen in ('gratis', 'stripe', 'mercadopago', 'simulado', 'admin', 'transferencia'));

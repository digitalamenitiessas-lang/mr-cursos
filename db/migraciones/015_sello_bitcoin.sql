-- Sello en Bitcoin (OpenTimestamps) de cada certificado.
-- Se sellan los datos del certificado, no el PDF: el PDF se arma en cada descarga y su diseño puede cambiar.
-- sello_texto es exactamente lo que se selló; quien quiera comprobarlo baja ese texto y el comprobante .ots.
-- A la cadena de bloques solo va una huella: ni el nombre ni ningún otro dato del alumno.
alter table certificados
  add column sello_texto text,
  add column sello_huella text,                -- SHA-256 de sello_texto, en hexadecimal
  add column sello_ots text,                   -- comprobante OpenTimestamps en base64
  add column sello_pedido_at timestamptz,      -- último pedido a los calendarios
  add column sello_revisado_at timestamptz,    -- última vez que se preguntó si ya entró en un bloque
  add column sello_bloque integer,             -- bloque de Bitcoin, ya comprobado contra dos exploradores
  add column sello_bloque_at timestamptz;      -- hora del bloque

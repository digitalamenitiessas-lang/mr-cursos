-- Ingreso con Google: identificador estable de la cuenta de Google (claim «sub»).
alter table usuarios add column if not exists google_sub text unique;

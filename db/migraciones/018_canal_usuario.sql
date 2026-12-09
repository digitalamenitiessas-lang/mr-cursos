-- Por dónde llegó la persona cuando creó la cuenta (por ejemplo 'ig' con el link cursos.marcorossi.com.ar/ig).
alter table usuarios add column if not exists canal text;

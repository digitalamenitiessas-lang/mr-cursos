-- Cursos en vivo (por Zoom): fechas, enlace de la reunión (solo para inscriptos), cupo real y destacado en el inicio.
-- Las clases de un curso en vivo pueden no tener video: la grabación se carga después y el curso sigue como uno grabado.
alter table cursos
  add column if not exists modalidad text not null default 'grabado' check (modalidad in ('grabado', 'en_vivo')),
  add column if not exists fechas_texto text not null default '',
  add column if not exists fecha_inicio date,
  add column if not exists enlace_vivo text,
  add column if not exists cupo integer check (cupo is null or cupo > 0),
  add column if not exists destacado boolean not null default false;

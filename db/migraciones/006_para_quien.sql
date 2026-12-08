-- «Para quién es» de cada curso: bloque propio en la página, separado de la descripción.
alter table cursos add column if not exists para_quien text not null default '';

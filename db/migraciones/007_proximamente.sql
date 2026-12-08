-- «Próximamente»: el curso figura en el catálogo, en gris y sin inscripción ni pago.
alter table cursos drop constraint if exists cursos_estado_check;
alter table cursos add constraint cursos_estado_check check (estado in ('borrador', 'publicado', 'proximamente'));

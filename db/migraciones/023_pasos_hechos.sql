-- «Lo hice» del paso a paso: cada alumno marca los pasos que completó y el docente ve, en Modo clase,
-- cuántos van para saber cuándo seguir.
create table if not exists pasos_hechos (
  paso_id uuid not null references pasos(id) on delete cascade,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (paso_id, usuario_id)
);

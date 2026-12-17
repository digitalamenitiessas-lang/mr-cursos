-- Escalera del curso («Del chat al agente»): los escalones que el alumno va subiendo. Cada uno puede apuntar
-- a un paso del paso a paso (se marca solo cuando el alumno lo hace) o quedar a la vista para un encuentro próximo.
-- Forma: [{ "titulo": "...", "detalle": "...", "paso_id": "uuid" | null, "encuentro": 1 }]
alter table cursos add column if not exists escalera jsonb not null default '[]';

-- «Controlá tu respuesta»: lo que el alumno revisa por su cuenta después de hacer el paso (una línea por control).
alter table pasos add column if not exists control text not null default '';

-- «Mi caja de herramientas»: lo que cada alumno guarda de lo que construyó en el curso
-- (pedidos, instrucciones de proyecto, skills, herramientas). Es suyo: nadie más lo ve.
create table if not exists herramientas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  curso_id uuid not null references cursos(id) on delete cascade,
  tipo text not null default 'pedido' check (tipo in ('pedido', 'instrucciones', 'skill', 'herramienta', 'otro')),
  titulo text not null,
  contenido text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists herramientas_usuario on herramientas (usuario_id, curso_id, created_at);

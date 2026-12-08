-- Imágenes subidas desde el panel (portadas de cursos). Se guardan en la base: el servicio corre con el
-- disco en solo lectura y así quedan en los mismos respaldos que el resto.
create table if not exists imagenes (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('image/jpeg', 'image/png', 'image/webp')),
  datos bytea not null,
  subida_por uuid references usuarios(id) on delete set null,
  created_at timestamptz not null default now()
);

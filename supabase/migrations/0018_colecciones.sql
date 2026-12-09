-- 0018 · Colecciones guardadas (bloque 6 de la hoja de ruta v2)
--
-- Una colección es una búsqueda con nombre: palabras (opcional), tipos (vacío = todos) y si
-- incluye lo terminado. Las marcadas como favoritas salen arriba en la Biblioteca. No guarda
-- elementos: se calcula al abrirla.
--
-- Se aplica desde el SQL Editor de Supabase. Es idempotente. Sin ella la app funciona igual y
-- Colecciones avisa de que falta.

create table if not exists public.collections (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name         text not null check (length(btrim(name)) > 0),
  query        text not null default '',
  types        text[] not null default '{}',
  include_done boolean not null default false,
  pinned       boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists collections_user_name_uniq on public.collections (user_id, lower(btrim(name)));

alter table public.collections enable row level security;

drop policy if exists collections_owner on public.collections;
create policy collections_owner on public.collections
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_allowed_user()))
  with check (user_id = (select auth.uid()) and (select private.is_allowed_user()));

-- 0015 · Relaciones entre elementos (bloque 4 de la hoja de ruta v2)
--
-- Dos elementos «van juntos» (un enlace que inspiró una idea, una compra que es opción para un
-- regalo). Una fila por par, sin dirección: a_id < b_id, así el par es único en cualquier orden.
-- Borrar un elemento de verdad borra sus relaciones; la papelera no (la app las oculta).
--
-- Se aplica desde el SQL Editor de Supabase. Es idempotente. Sin ella la app funciona igual y
-- la hoja de un elemento no enseña «Relacionado».

create table if not exists public.item_relations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  a_id       uuid not null references public.items(id) on delete cascade,
  b_id       uuid not null references public.items(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint item_relations_ordered check (a_id < b_id)
);
create unique index if not exists item_relations_pair_uniq on public.item_relations (a_id, b_id);
create index if not exists item_relations_b_idx on public.item_relations (b_id);

alter table public.item_relations enable row level security;

drop policy if exists item_relations_owner on public.item_relations;
create policy item_relations_owner on public.item_relations
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_allowed_user()))
  with check (user_id = (select auth.uid()) and (select private.is_allowed_user()));

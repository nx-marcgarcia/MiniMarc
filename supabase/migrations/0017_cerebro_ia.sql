-- 0017 · Búsqueda por significado y texto de fotos (bloque 5 v2, parte con IA)
--
-- Aplicar DESPUÉS de 0016 (usa public.search_data_text). Desde el SQL Editor de Supabase; es
-- idempotente. Sin ella la app funciona como antes: no hay «Por significado», ni «Pregúntale a
-- mi cerebro» usa vectores, ni se lee el texto de las fotos.
--
-- 1. item_embeddings: un vector (gemini-embedding-001, 768 dimensiones) por elemento que no es de
--    Trabajo, con el hash del texto del que salió (solo se recalcula lo que cambia). Se borra con
--    el elemento.
-- 2. match_items(): los elementos más parecidos a un vector, con los permisos de quien llama (RLS),
--    sin papelera ni Trabajo.
-- 3. items.photo_text: el texto leído de las fotos de un elemento; entra en search_text.
--    item_photos.text_read_at: cuándo se leyó una foto (también si no tenía texto).

create extension if not exists vector with schema extensions;

create table if not exists public.item_embeddings (
  item_id      uuid primary key references public.items(id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  embedding    extensions.vector(768) not null,
  content_hash text not null,
  model        text not null,
  updated_at   timestamptz not null default now()
);
create index if not exists item_embeddings_user_idx on public.item_embeddings (user_id);
create index if not exists item_embeddings_hnsw on public.item_embeddings
  using hnsw (embedding extensions.vector_cosine_ops);

alter table public.item_embeddings enable row level security;

drop policy if exists item_embeddings_owner on public.item_embeddings;
create policy item_embeddings_owner on public.item_embeddings
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_allowed_user()))
  with check (user_id = (select auth.uid()) and (select private.is_allowed_user()));

create or replace function public.match_items(query_embedding extensions.vector(768), match_count int, min_similarity float)
returns table (item_id uuid, similarity float)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.item_id, 1 - (e.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.item_embeddings e
  join public.items i on i.id = e.item_id
  where i.deleted_at is null
    and coalesce(i.area, '') <> 'trabajo'
    and 1 - (e.embedding operator(extensions.<=>) query_embedding) >= min_similarity
  order by e.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 50);
$$;

alter table public.items add column if not exists photo_text text;
alter table public.item_photos add column if not exists text_read_at timestamptz;

-- search_text de 0016, más el texto de las fotos.
alter table public.items drop column if exists search_text;
alter table public.items
  add column search_text text generated always as (
    public.search_normalize(
      coalesce(title, '') || ' ' || coalesce(notes, '') || ' ' || coalesce(source_text, '') || ' ' ||
      coalesce(author, '') || ' ' || coalesce(link_title, '') || ' ' || public.search_data_text(data, tags) || ' ' ||
      coalesce(photo_text, '')
    )
  ) stored;

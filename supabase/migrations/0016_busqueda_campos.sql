-- 0016 · La búsqueda mira también los campos propios, las subtareas y los tags (bloque 5 v2)
--
-- Hasta ahora items.search_text (0009) era title, notes, source_text, author y link_title. Ahora
-- añade todos los textos de items.data (siguiente paso de una idea, notas de lectura de un libro,
-- «esperando a», variante de una compra, los títulos de las subtareas…) y los tags.
--
-- Una columna generada no se puede cambiar de expresión en todas las versiones de Postgres: se
-- borra y se vuelve a crear (se recalcula sola para todas las filas). Ningún índice ni vista
-- depende de ella. Se aplica desde el SQL Editor de Supabase; es idempotente. Sin ella todo
-- funciona igual y la búsqueda sigue mirando solo lo de antes.

-- Los textos de un jsonb a cualquier profundidad, separados por espacios (números y booleanos no).
create or replace function public.search_data_text(d jsonb, tags text[])
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce((
    select string_agg(v #>> '{}', ' ')
    from jsonb_path_query(coalesce(d, '{}'::jsonb), 'strict $.**') as t(v)
    where jsonb_typeof(v) = 'string'
  ), '') || ' ' || coalesce(array_to_string(tags, ' '), '');
$$;

alter table public.items drop column if exists search_text;

alter table public.items
  add column search_text text generated always as (
    public.search_normalize(
      coalesce(title, '') || ' ' || coalesce(notes, '') || ' ' || coalesce(source_text, '') || ' ' ||
      coalesce(author, '') || ' ' || coalesce(link_title, '') || ' ' || public.search_data_text(data, tags)
    )
  ) stored;

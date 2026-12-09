-- 0019 · Historial de cambios de los elementos (hoja de ruta v2, idea 10)
--
-- Cada cambio de CONTENIDO de un elemento (título, notas, estado, tipo, campos propios, fecha,
-- tags, área, archivado, proyecto, persona, tienda, enlace, papelera) deja una fila con lo que
-- había antes y lo que hay después, solo de las columnas que cambiaron. Lo escribe un trigger,
-- así cuenta venga de donde venga el cambio (web, Siri, extensión, cron). Lo técnico (calendario,
-- vistas previas, posponer, texto de fotos) no se apunta.
--
-- Se guarda 180 días (el cron borra lo anterior). Se aplica desde el SQL Editor de Supabase; es
-- idempotente. Sin ella la app funciona igual y la hoja no enseña «Historial».

create table if not exists public.item_history (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  item_id    uuid not null references public.items(id) on delete cascade,
  changed_at timestamptz not null default now(),
  -- { "columna": { "from": valor, "to": valor }, ... }
  changes    jsonb not null
);
create index if not exists item_history_item_idx on public.item_history (item_id, changed_at desc);
create index if not exists item_history_user_time_idx on public.item_history (user_id, changed_at);

alter table public.item_history enable row level security;

drop policy if exists item_history_owner on public.item_history;
create policy item_history_owner on public.item_history
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_allowed_user()))
  with check (user_id = (select auth.uid()) and (select private.is_allowed_user()));

-- security definer: the row is written for the item's owner also when the change comes from the
-- service role (cron, Siri), where auth.uid() is null.
create or replace function private.items_record_history() returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  cols text[] := array['title', 'notes', 'status', 'type', 'data', 'due_at', 'has_time', 'tags', 'area', 'archived',
                       'project_id', 'person_id', 'store_id', 'link', 'deleted_at'];
  col text;
  old_row jsonb := to_jsonb(old);
  new_row jsonb := to_jsonb(new);
  diff jsonb := '{}'::jsonb;
begin
  foreach col in array cols loop
    if new_row ? col and (old_row -> col) is distinct from (new_row -> col) then
      diff := diff || jsonb_build_object(col, jsonb_build_object('from', old_row -> col, 'to', new_row -> col));
    end if;
  end loop;
  if diff <> '{}'::jsonb then
    insert into public.item_history (user_id, item_id, changes) values (new.user_id, new.id, diff);
  end if;
  return new;
end;
$fn$;

drop trigger if exists items_record_history on public.items;
create trigger items_record_history
  after update on public.items
  for each row execute function private.items_record_history();

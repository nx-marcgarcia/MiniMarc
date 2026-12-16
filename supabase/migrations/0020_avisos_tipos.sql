-- 0020 · Qué avisos quiere Marc (Ajustes → Avisos → «Qué te recuerdo»)
--
-- Los tipos de aviso apagados (idea_olvidada, libro_pendiente…): no salen ni por Telegram, ni por
-- Web Push, ni en «Para hoy». Vacío = todos encendidos, como hasta ahora.
--
-- Se aplica desde el SQL Editor de Supabase; es idempotente. Sin ella todo funciona igual y el
-- bloque «Qué te recuerdo» no se puede guardar.

alter table public.settings
  add column if not exists muted_kinds text[] not null default '{}';

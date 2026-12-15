-- 0021 · Vídeos: las categorías que añade Marc (Ajustes → Vídeos)
--
-- Las fijas (Recetas, Fit, Trucos de cocina, Coche, Otros) viven en el código; aquí solo las que
-- Marc añade. Los vídeos en sí son items de tipo `video` con sus campos en `data`: no necesitan
-- columnas nuevas, y la búsqueda (0016) ya mira todos los textos de `data`.
--
-- Se aplica desde el SQL Editor de Supabase; es idempotente. Sin ella todo funciona igual y solo
-- no se pueden guardar categorías propias.

alter table public.settings
  add column if not exists video_categories text[] not null default '{}';

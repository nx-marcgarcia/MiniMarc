import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

it('0021 añade las categorías de vídeo a settings, idempotente', () => {
  const s = readFileSync(path.join(__dirname, '../../supabase/migrations/0021_videos.sql'), 'utf8').replace(/--.*$/gm, '');
  expect(s).toMatch(/alter table public\.settings\s+add column if not exists video_categories text\[\] not null default '\{\}'/);
});

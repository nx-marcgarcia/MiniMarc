import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cleanExtraCategories, createVideoCategoriesRepo, MISSING_0021, videoCategories } from '@/lib/db/videoCategories';

/** A settings table that does not have the column yet (0021 not applied). */
function clientWithout0021(): SupabaseClient {
  const err = { code: '42703', message: 'column settings.video_categories does not exist' };
  const q = {
    select: () => q,
    update: () => q,
    eq: () => q,
    maybeSingle: async () => ({ data: null, error: err }),
    then: (res: (v: unknown) => unknown) => Promise.resolve({ error: err }).then(res),
  };
  return { from: () => q } as unknown as SupabaseClient;
}

describe('categorías de vídeo', () => {
  it('las fijas, luego las de Marc, Otros al final, sin repetir', () => {
    expect(videoCategories(['Postres', 'fit', ' ', 'Otros'])).toEqual(['Recetas', 'Fit', 'Trucos de cocina', 'Coche', 'Postres', 'Otros']);
  });

  it('solo se guardan las nuevas', () => {
    expect(cleanExtraCategories(['Postres', 'Recetas', 'postres', 'Bricolaje'])).toEqual(['Postres', 'Bricolaje']);
  });

  it('sin 0021: se leen vacías y guardar pide la migración', async () => {
    const repo = createVideoCategoriesRepo(clientWithout0021(), 'u1');
    await expect(repo.get()).resolves.toEqual([]);
    await expect(repo.set(['Postres'])).rejects.toThrow(MISSING_0021);
  });
});

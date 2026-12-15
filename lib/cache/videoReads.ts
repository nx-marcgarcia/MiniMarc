/** Vídeos as the pages read them (same caching as lib/cache/reads.ts). */
import { cacheLife } from 'next/cache';
import { sessionDeps } from '@/lib/actions/server';
import { createVideoCategoriesRepo, videoCategories } from '@/lib/db/videoCategories';
import { loadPhotoMap } from '@/lib/photos/server';
import { createClient } from '@/lib/supabase/server';
import { tagUserData } from './server';

/** Marc's own categories (Ajustes); empty before 0021. */
export async function readVideoCategories(): Promise<string[]> {
  'use cache: private';
  cacheLife('userData');
  const { userId } = await sessionDeps();
  tagUserData(userId, ['settings']);
  return createVideoCategoriesRepo(await createClient(), userId)
    .get()
    .catch(() => []);
}

/** Every video not archived, its cover (first photo) and the categories to filter by. */
export async function readVideos() {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items', 'settings']);
  const [items, extra] = await Promise.all([deps.items.listItems({ type: 'video', archived: false }), readVideoCategories()]);
  return { items, photos: await loadPhotoMap(items), categories: videoCategories(extra) };
}

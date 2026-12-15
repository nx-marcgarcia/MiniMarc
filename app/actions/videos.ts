'use server';

import { unstable_rethrow } from 'next/navigation';
import { attempt, type ActionResult } from '@/lib/actions/result';
import { runAction } from '@/lib/actions/server';
import { invalidate } from '@/lib/cache/server';
import { WRITES } from '@/lib/cache/tags';
import { createVideoCategoriesRepo } from '@/lib/db/videoCategories';
import type { Item } from '@/lib/db/types';
import { createClient, requireUser } from '@/lib/supabase/server';
import { requeueVideo } from '@/lib/videos/retry';

const SAVE_FAILED = 'No se ha podido guardar. Revisa la conexión e inténtalo de nuevo.';

/** «Reintentar» in a video's ficha: processed again after the response (withServerVideos). */
export async function retryVideo(id: string): Promise<ActionResult<Item>> {
  const run = runAction;
  return run(WRITES.item, (d) => requeueVideo(d.items, id), SAVE_FAILED);
}

/** Ajustes → Vídeos: the categories Marc adds to the fixed ones. */
export async function saveVideoCategories(list: string[]): Promise<ActionResult<void>> {
  let userId: string | null = null;
  const result = await attempt(
    async () => {
      const user = await requireUser();
      userId = user.id;
      await createVideoCategoriesRepo(await createClient(), user.id).set(Array.isArray(list) ? list.filter((c) => typeof c === 'string').slice(0, 30) : []);
    },
    SAVE_FAILED,
    unstable_rethrow,
  );
  if (userId) invalidate(userId, WRITES.settings);
  return result;
}

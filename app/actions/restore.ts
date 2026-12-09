'use server';

import { unstable_rethrow } from 'next/navigation';
import { existingIds, restoreItems, restoreRelations, type RestoreChunkResult } from '@/lib/actions/restore';
import { attempt, type ActionResult } from '@/lib/actions/result';
import { runAction } from '@/lib/actions/server';
import { WRITES } from '@/lib/cache/tags';
import { createSupabaseBackend } from '@/lib/db/backend';
import { createSupabaseRelationsRepo } from '@/lib/db/relations';
import { createSupabaseStoresRepo } from '@/lib/db/stores';
import type { BackupItem } from '@/lib/restore/backup';
import { createClient, requireUser } from '@/lib/supabase/server';

const run = runAction;

/** Restore preview: which ids of the copy the app already has. Read only. */
export async function restorePreview(ids: string[]): Promise<ActionResult<string[]>> {
  return attempt(
    async () => {
      await requireUser();
      return existingIds(createSupabaseBackend(await createClient()), Array.isArray(ids) ? ids.map(String).slice(0, 20000) : []);
    },
    'No se ha podido leer lo que ya tienes.',
    unstable_rethrow,
  );
}

/** One part of a restore: these items, under their own ids. */
export async function restoreChunk(items: BackupItem[]): Promise<ActionResult<RestoreChunkResult>> {
  return run(
    WRITES.item,
    async (deps) => restoreItems({ ...deps, stores: createSupabaseStoresRepo(await createClient()) }, Array.isArray(items) ? items : []),
    'No se ha podido restaurar esta parte. Revisa la conexión e inténtalo de nuevo.',
  );
}

export async function restoreRelationPairs(pairs: { aId: string; bId: string }[]): Promise<ActionResult<number>> {
  return run(WRITES.item, async () => restoreRelations(createSupabaseRelationsRepo(await createClient()), Array.isArray(pairs) ? pairs : []), 'No se han podido restaurar las relaciones.');
}

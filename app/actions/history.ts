'use server';

import { unstable_rethrow } from 'next/navigation';
import { loadHistory, restoreEntry, type HistoryView } from '@/lib/actions/history';
import { attempt, type ActionResult } from '@/lib/actions/result';
import { runAction } from '@/lib/actions/server';
import { WRITES } from '@/lib/cache/tags';
import { createSupabaseHistoryRepo } from '@/lib/db/history';
import { createClient, requireUser } from '@/lib/supabase/server';

const run = runAction;

/** The sheet's «Historial» (read only). Empty and unavailable before 0019. */
export async function getHistory(itemId: string): Promise<ActionResult<HistoryView>> {
  return attempt(
    async () => {
      await requireUser();
      return loadHistory(createSupabaseHistoryRepo(await createClient()), String(itemId));
    },
    'No se ha podido leer el historial.',
    unstable_rethrow,
  );
}

/** «Volver a antes de este cambio». */
export async function restoreHistory(entryId: string): Promise<ActionResult<null>> {
  return run(
    WRITES.item,
    async (deps) => {
      await restoreEntry({ ...deps, history: createSupabaseHistoryRepo(await createClient()) }, String(entryId));
      return null;
    },
    'No se ha podido deshacer. Revisa la conexión e inténtalo de nuevo.',
  );
}

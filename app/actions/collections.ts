'use server';

import { unstable_rethrow } from 'next/navigation';
import * as core from '@/lib/actions/collections';
import type { ActionResult } from '@/lib/actions/result';
import { createActionRunner } from '@/lib/actions/run';
import { invalidate } from '@/lib/cache/server';
import { createSupabaseCollectionsRepo, type Collection, type CollectionsRepo } from '@/lib/db/collections';
import { createClient, requireUser } from '@/lib/supabase/server';

/* Colecciones guardadas (0018). Session client and RLS; nothing goes to the AI. */

async function session(): Promise<{ userId: string; deps: CollectionsRepo }> {
  const [user, client] = await Promise.all([requireUser(), createClient()]);
  return { userId: user.id, deps: createSupabaseCollectionsRepo(client) };
}

const run = createActionRunner<CollectionsRepo>({ session, invalidate, rethrow: unstable_rethrow });
const FAILED = 'No se ha podido guardar. Revisa la conexión e inténtalo de nuevo.';
// The Biblioteca and the collection pages read them with the item lists.
const SCOPES = ['items'] as const;

export async function createCollection(fd: FormData): Promise<ActionResult<Collection>> {
  return run(SCOPES, (repo) => core.createCollection(repo, fd), FAILED);
}

export async function updateCollection(id: string, fd: FormData): Promise<ActionResult<Collection>> {
  return run(SCOPES, (repo) => core.updateCollection(repo, String(id), fd), FAILED);
}

export async function setCollectionPinned(id: string, pinned: boolean): Promise<ActionResult<Collection>> {
  return run(SCOPES, (repo) => core.setPinned(repo, String(id), pinned === true), FAILED);
}

export async function deleteCollection(id: string): Promise<ActionResult<void>> {
  return run(SCOPES, (repo) => core.deleteCollection(repo, String(id)), 'No se ha podido eliminar.');
}

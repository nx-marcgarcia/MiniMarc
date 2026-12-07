'use server';

import { unstable_rethrow } from 'next/navigation';
import { loadRelations, relate, unrelate, type RelationsDeps, type RelationsView } from '@/lib/actions/relations';
import type { ActionResult } from '@/lib/actions/result';
import { createActionRunner } from '@/lib/actions/run';
import { invalidate } from '@/lib/cache/server';
import { createSupabaseRelationsRepo } from '@/lib/db/relations';
import { createSupabaseSearch } from '@/lib/search/supabase';
import { createClient, requireUser } from '@/lib/supabase/server';

/* La hoja de un elemento: «Relacionado» y «Dónde se menciona» (0015). Sesión y RLS; nada va a la IA. */

async function relationsSession(): Promise<{ userId: string; deps: RelationsDeps }> {
  const [user, client] = await Promise.all([requireUser(), createClient()]);
  return { userId: user.id, deps: { relations: createSupabaseRelationsRepo(client), search: createSupabaseSearch(client) } };
}

const run = createActionRunner<RelationsDeps>({ session: relationsSession, invalidate, rethrow: unstable_rethrow });

const id = (v: unknown) => String(v ?? '').slice(0, 100);

/** Read only: no cached list shows relations yet. */
export async function getRelations(itemId: string, title: string): Promise<ActionResult<RelationsView>> {
  return run([], (deps) => loadRelations(deps, id(itemId), String(title ?? '').slice(0, 300)), 'No se han podido leer los elementos relacionados.');
}

export async function relateItems(itemId: string, otherId: string): Promise<ActionResult<void>> {
  return run(['items'], (deps) => relate(deps, id(itemId), id(otherId)), 'No se ha podido relacionar. Revisa la conexión e inténtalo de nuevo.');
}

export async function unrelateItems(itemId: string, otherId: string): Promise<ActionResult<void>> {
  return run(['items'], (deps) => unrelate(deps, id(itemId), id(otherId)), 'No se ha podido quitar la relación. Revisa la conexión e inténtalo de nuevo.');
}

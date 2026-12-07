'use server';

import { unstable_rethrow } from 'next/navigation';
import { loadRelations, relate, unrelate, type RelationsView } from '@/lib/actions/relations';
import { attempt, type ActionResult } from '@/lib/actions/result';
import { createSupabaseRelationsRepo } from '@/lib/db/relations';
import { createSupabaseSearch } from '@/lib/search/supabase';
import { createClient, requireUser } from '@/lib/supabase/server';

/* La hoja de un elemento: «Relacionado» y «Dónde se menciona» (0015). Sesión y RLS; nada va a la IA. */

async function deps() {
  await requireUser();
  const client = await createClient();
  return { relations: createSupabaseRelationsRepo(client), search: createSupabaseSearch(client) };
}

export async function getRelations(itemId: string, title: string): Promise<ActionResult<RelationsView>> {
  return attempt(async () => loadRelations(await deps(), String(itemId), String(title ?? '')), 'No se han podido leer los elementos relacionados.', unstable_rethrow);
}

export async function relateItems(itemId: string, otherId: string): Promise<ActionResult<void>> {
  return attempt(async () => relate(await deps(), String(itemId), String(otherId)), 'No se ha podido relacionar. Revisa la conexión e inténtalo de nuevo.', unstable_rethrow);
}

export async function unrelateItems(itemId: string, otherId: string): Promise<ActionResult<void>> {
  return attempt(async () => unrelate(await deps(), String(itemId), String(otherId)), 'No se ha podido quitar la relación. Revisa la conexión e inténtalo de nuevo.', unstable_rethrow);
}

'use server';

import { unstable_rethrow } from 'next/navigation';
import { attempt, type ActionResult } from '@/lib/actions/result';
import { loadPhotoMap } from '@/lib/photos/server';
import type { PhotoMap } from '@/lib/photos/view';
import { runSearch, type SearchResults } from '@/lib/search/query';
import { createSupabaseSearch } from '@/lib/search/supabase';
import { createClient, requireUser } from '@/lib/supabase/server';
import { createGeminiEmbedder } from '@/lib/ai/gemini';
import { createSupabaseBackend } from '@/lib/db/backend';
import { createSupabaseEmbeddingStore } from '@/lib/db/embeddings';
import type { Item } from '@/lib/db/types';
import { searchBySense } from '@/lib/semantic/search';

export type SearchResponse = SearchResults & { photos: PhotoMap };

/**
 * /buscar: items (title, notes, original text, author, link title) and people (name, notes),
 * without case or accents, grouped as the lists are. Deleted items only with `includeDeleted`
 * (the Papelera switch). Signed-in user only (session client, RLS). Never logs the query.
 */
export async function search(query: string, includeDeleted: boolean): Promise<ActionResult<SearchResponse>> {
  return attempt(
    async () => {
      await requireUser();
      const results = await runSearch(createSupabaseSearch(await createClient()), String(query ?? ''), {
        includeDeleted: includeDeleted === true,
      });
      const items = results.groups.flatMap((g) => (g.kind === 'items' ? g.items.filter((i) => !i.deletedAt) : []));
      return { ...results, photos: await loadPhotoMap(items) };
    },
    'No se ha podido buscar. Revisa la conexión e inténtalo de nuevo.',
    unstable_rethrow,
  );
}

export type SenseResponse = { items: Item[]; photos: PhotoMap };

/**
 * /buscar «Por significado» (0017): items close in meaning to the query, without the ones the
 * text search already showed (`exclude`). One embedding call (the query only: no item text goes
 * to the AI here). Never papelera nor Trabajo. Empty before 0017.
 */
export async function searchSense(query: string, exclude: string[]): Promise<ActionResult<SenseResponse>> {
  return attempt(
    async () => {
      await requireUser();
      const client = await createClient();
      const items = await searchBySense(
        { embedder: createGeminiEmbedder(), store: createSupabaseEmbeddingStore(client), backend: createSupabaseBackend(client) },
        String(query ?? ''),
        { exclude: Array.isArray(exclude) ? exclude.slice(0, 200).map(String) : [] },
      );
      return { items, photos: await loadPhotoMap(items) };
    },
    'No se ha podido buscar por significado.',
    unstable_rethrow,
  );
}

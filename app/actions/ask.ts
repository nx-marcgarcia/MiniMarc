'use server';

import { unstable_rethrow } from 'next/navigation';
import { createGeminiEmbedder, createGeminiProvider } from '@/lib/ai/gemini';
import { askBrain, type AskResult } from '@/lib/ask/ask';
import { attempt, UserError, type ActionResult } from '@/lib/actions/result';
import { createSupabaseBackend } from '@/lib/db/backend';
import { createSupabaseEmbeddingStore } from '@/lib/db/embeddings';
import { createSupabaseProjectsRepo } from '@/lib/db/projects';
import { createSupabaseSearch } from '@/lib/search/supabase';
import { searchBySense } from '@/lib/semantic/search';
import { workProjectIdsFrom } from '@/lib/semantic/upkeep';
import { createClient, requireUser } from '@/lib/supabase/server';

/**
 * /preguntar: answers from Marc's items only (session client, RLS), with the items used. Two AI
 * calls at most (the question's vector and the answer). Never Trabajo. Nothing is stored or logged.
 */
export async function askQuestion(question: string): Promise<ActionResult<AskResult>> {
  return attempt(
    async () => {
      await requireUser();
      const q = String(question ?? '').trim();
      if (!q) throw new UserError('Escribe una pregunta.');
      const client = await createClient();
      const backend = createSupabaseBackend(client);
      const embedder = createGeminiEmbedder();
      const store = createSupabaseEmbeddingStore(client);
      return askBrain(
        {
          search: createSupabaseSearch(client),
          bySense: (text) => searchBySense({ embedder, store, backend }, text, { max: 12, min: 0.5 }),
          ai: createGeminiProvider(),
          workProjectIds: workProjectIdsFrom(createSupabaseProjectsRepo(client)),
          now: new Date(),
        },
        q,
      );
    },
    'No he podido responder ahora. Inténtalo dentro de un rato.',
    unstable_rethrow,
  );
}

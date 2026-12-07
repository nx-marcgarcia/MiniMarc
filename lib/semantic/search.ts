/** «Por significado»: the items closest to a query, beyond what the text search already found. */
import type { Embedder } from '@/lib/ai/provider';
import type { DbBackend } from '@/lib/db/backend';
import type { EmbeddingStore } from '@/lib/db/embeddings';
import { rowToItem } from '@/lib/db/items';
import type { Item } from '@/lib/db/types';

export const SENSE_MAX = 8;
export const DEFAULT_MIN_SIMILARITY = 0.62;
/** Shorter queries are not worth a call. */
export const SENSE_MIN_CHARS = 3;

export function minSimilarity(env: string | undefined = process.env.SEMANTIC_MIN_SIMILARITY): number {
  const n = Number(env);
  return Number.isFinite(n) && n > 0 && n < 1 ? n : DEFAULT_MIN_SIMILARITY;
}

export type SenseDeps = { embedder: Embedder; store: EmbeddingStore; backend: DbBackend };

/**
 * Items by meaning, most similar first, without `exclude` (what the text search showed). One
 * embedding call; none for a short query or before 0017. Never papelera nor Trabajo.
 */
export async function searchBySense(deps: SenseDeps, query: string, opts: { exclude?: Iterable<string>; max?: number; min?: number } = {}): Promise<Item[]> {
  const q = query.trim().slice(0, 300);
  if (q.length < SENSE_MIN_CHARS) return [];
  if (!(await deps.store.available())) return [];
  const [vector] = await deps.embedder.embed([q], 'query');
  const skip = new Set(opts.exclude ?? []);
  const max = opts.max ?? SENSE_MAX;
  const matches = (await deps.store.match(vector, max + skip.size, opts.min ?? minSimilarity())).filter((m) => !skip.has(m.itemId)).slice(0, max);
  if (matches.length === 0) return [];
  const rows = await deps.backend.select('items', { in: { id: matches.map((m) => m.itemId) }, isNull: ['deleted_at'] });
  const byId = new Map(rows.map((r) => [String(r.id), rowToItem(r)]));
  return matches.map((m) => byId.get(m.itemId)).filter((i): i is Item => i !== undefined && i.area !== 'trabajo');
}

/**
 * Vectors of the items (0017) for the búsqueda por significado. Not over DbBackend: it needs
 * upsert and an RPC (match_items). Reads tolerate the missing migration (empty / unavailable);
 * writes do not. A memory version with the same contract is here for tests.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isMissingTable } from './missingTable';

export type EmbeddingRow = { itemId: string; hash: string; model: string };
export type EmbeddingWrite = EmbeddingRow & { vector: number[] };
export type Match = { itemId: string; similarity: number };

export interface EmbeddingStore {
  /** False before 0017. */
  available(): Promise<boolean>;
  /** What is indexed now (no vectors), to tell what changed. Empty before 0017. */
  list(): Promise<EmbeddingRow[]>;
  upsert(rows: EmbeddingWrite[]): Promise<void>;
  remove(itemIds: string[]): Promise<void>;
  /** Most similar first; never papelera nor Trabajo (match_items). Empty before 0017. */
  match(vector: number[], count: number, minSimilarity: number): Promise<Match[]>;
}

const missingFunction = (m: string) => /could not find the function|function .* does not exist/i.test(m);

export function createSupabaseEmbeddingStore(client: SupabaseClient, opts: { userId?: string } = {}): EmbeddingStore {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const own = <Q,>(q: Q): Q => (opts.userId ? (q as any).eq('user_id', opts.userId) : q);
  return {
    async available() {
      const res = await own(client.from('item_embeddings').select('item_id').limit(1));
      if (res.error && isMissingTable(new Error(res.error.message))) return false;
      if (res.error) throw new Error(`select item_embeddings: ${res.error.message}`);
      return true;
    },
    async list() {
      const out: EmbeddingRow[] = [];
      // PostgREST pages at 1000 rows.
      for (let from = 0; ; from += 1000) {
        const res = await own(client.from('item_embeddings').select('item_id, content_hash, model')).range(from, from + 999);
        if (res.error) {
          if (isMissingTable(new Error(res.error.message))) return [];
          throw new Error(`select item_embeddings: ${res.error.message}`);
        }
        const rows = (res.data ?? []) as { item_id: string; content_hash: string; model: string }[];
        out.push(...rows.map((r) => ({ itemId: r.item_id, hash: r.content_hash, model: r.model })));
        if (rows.length < 1000) return out;
      }
    },
    async upsert(rows) {
      if (rows.length === 0) return;
      const res = await client.from('item_embeddings').upsert(
        rows.map((r) => ({
          item_id: r.itemId,
          ...(opts.userId && { user_id: opts.userId }),
          embedding: JSON.stringify(r.vector),
          content_hash: r.hash,
          model: r.model,
          updated_at: new Date().toISOString(),
        })),
        { onConflict: 'item_id' },
      );
      if (res.error) throw new Error(`upsert item_embeddings: ${res.error.message}`);
    },
    async remove(itemIds) {
      if (itemIds.length === 0) return;
      const res = await own(client.from('item_embeddings').delete().in('item_id', itemIds));
      if (res.error) throw new Error(`delete item_embeddings: ${res.error.message}`);
    },
    async match(vector, count, minSimilarity) {
      const res = await client.rpc('match_items', { query_embedding: JSON.stringify(vector), match_count: count, min_similarity: minSimilarity });
      if (res.error) {
        if (missingFunction(res.error.message) || isMissingTable(new Error(res.error.message))) return [];
        throw new Error(`match_items: ${res.error.message}`);
      }
      return ((res.data ?? []) as { item_id: string; similarity: number }[]).map((r) => ({ itemId: r.item_id, similarity: Number(r.similarity) }));
    },
  };
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/**
 * In memory (tests). `exclude` plays the part of match_items' join: ids that are deleted or of
 * Trabajo at match time.
 */
export function createMemoryEmbeddingStore(opts: { exclude?: () => Promise<Set<string>> } = {}): EmbeddingStore & { rows: Map<string, EmbeddingWrite> } {
  const rows = new Map<string, EmbeddingWrite>();
  return {
    rows,
    async available() {
      return true;
    },
    async list() {
      return [...rows.values()].map(({ itemId, hash, model }) => ({ itemId, hash, model }));
    },
    async upsert(list) {
      for (const r of list) rows.set(r.itemId, { ...r });
    },
    async remove(ids) {
      for (const id of ids) rows.delete(id);
    },
    async match(vector, count, min) {
      const skip = (await opts.exclude?.()) ?? new Set<string>();
      return [...rows.values()]
        .filter((r) => !skip.has(r.itemId))
        .map((r) => ({ itemId: r.itemId, similarity: cosine(vector, r.vector) }))
        .filter((m) => m.similarity >= min)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, count);
    },
  };
}

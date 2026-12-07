/**
 * Búsqueda por significado (0017): which items get a vector, from what text, and the pass that
 * keeps the index up to date (the cron). Nothing of Trabajo is ever embedded: items with area
 * Trabajo or in a Trabajo project are left out, and their vector is removed if they had one.
 */
import { createHash } from 'node:crypto';
import type { Embedder } from '@/lib/ai/provider';
import type { EmbeddingStore } from '@/lib/db/embeddings';
import type { ItemsRepo } from '@/lib/db/items';
import type { Item } from '@/lib/db/types';
import { ITEM_TYPES, isItemType } from '@/lib/items/itemTypes';
import { dataStrings } from '@/lib/search/memory';

export const EMBED_TEXT_MAX = 2000;
/** Items embedded per pass (one call). */
export const EMBED_BATCH = 100;

/** Trabajo: by its area or its project's. */
export function isWorkItem(item: Pick<Item, 'area' | 'projectId'>, workProjectIds: ReadonlySet<string>): boolean {
  return item.area === 'trabajo' || (item.projectId !== null && workProjectIds.has(item.projectId));
}

/** The text an item is found by: its type, title, notes, own fields, author, link title and photo text. */
export function embedText(item: Item): string {
  const type = isItemType(item.type) ? ITEM_TYPES[item.type].label : item.type;
  const parts = [
    `${type}: ${item.title}`,
    item.notes,
    item.author && `Autor: ${item.author}`,
    item.linkTitle,
    // Not URLs (a cover, an invoice path): they say nothing about the meaning.
    dataStrings(item.data).filter((s) => !/^https?:\/\//.test(s) && !/^[a-z0-9_-]+\/.+\.[a-z]{3,4}$/i.test(s)).join(' · '),
    item.tags.length ? `Tags: ${item.tags.join(', ')}` : null,
    item.photoText && `Texto de las fotos: ${item.photoText}`,
  ];
  return parts.filter(Boolean).join('\n').slice(0, EMBED_TEXT_MAX);
}

export const textHash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 32);

export type RefreshDeps = {
  items: Pick<ItemsRepo, 'listItems'>;
  /** Ids of the Trabajo projects. */
  workProjectIds: () => Promise<Set<string>>;
  store: EmbeddingStore;
  embedder: Embedder;
  batch?: number;
};

export type RefreshResult = { embedded: number; removed: number; pending: number };

/**
 * One pass: vectors for new or changed items (up to `batch`, newest first, in one call), and
 * removal of those that became Trabajo. Deleted items keep theirs until purged (cascade);
 * match_items never returns them.
 */
export async function refreshEmbeddings(deps: RefreshDeps): Promise<RefreshResult> {
  if (!(await deps.store.available())) return { embedded: 0, removed: 0, pending: 0 };
  const [items, work, indexed] = await Promise.all([deps.items.listItems(), deps.workProjectIds(), deps.store.list()]);
  const current = new Map(indexed.map((r) => [r.itemId, r]));
  const toRemove = items.filter((i) => isWorkItem(i, work) && current.has(i.id)).map((i) => i.id);
  await deps.store.remove(toRemove);

  const stale = items
    .filter((i) => !isWorkItem(i, work))
    .map((item) => ({ item, text: embedText(item) }))
    .map((x) => ({ ...x, hash: textHash(x.text) }))
    .filter(({ item, hash }) => {
      const row = current.get(item.id);
      return !row || row.hash !== hash || row.model !== deps.embedder.model;
    })
    .sort((a, b) => b.item.updatedAt.localeCompare(a.item.updatedAt));
  const todo = stale.slice(0, deps.batch ?? EMBED_BATCH);
  if (todo.length === 0) return { embedded: 0, removed: toRemove.length, pending: 0 };
  const vectors = await deps.embedder.embed(
    todo.map((t) => t.text),
    'document',
  );
  await deps.store.upsert(todo.map((t, n) => ({ itemId: t.item.id, hash: t.hash, model: deps.embedder.model, vector: vectors[n] })));
  return { embedded: todo.length, removed: toRemove.length, pending: stale.length - todo.length };
}

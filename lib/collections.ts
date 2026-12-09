/** Colecciones guardadas: what a collection shows right now. Pure over injected sources. */
import type { Collection } from '@/lib/db/collections';
import type { ItemsRepo } from '@/lib/db/items';
import type { Item } from '@/lib/db/types';
import { ITEM_TYPE_IDS, ITEM_TYPES, isOpen } from '@/lib/items/itemTypes';
import { parseQuery, type SearchSource } from '@/lib/search/query';

export const COLLECTION_MAX = 200;

export type CollectionSection = { key: string; header: string; items: Item[] };

export type CollectionView = { sections: CollectionSection[]; total: number };

/** Its items: by words (the usual search) or, without words, every item of its types. */
export async function collectionItems(deps: { search: SearchSource; items: Pick<ItemsRepo, 'listItems'> }, c: Pick<Collection, 'query' | 'types' | 'includeDone'>): Promise<Item[]> {
  const types = new Set(c.types);
  const wanted = (i: Item) => !i.deletedAt && !i.needsReview && (types.size === 0 || types.has(i.type)) && (c.includeDone || isOpen(i));
  const query = c.query.trim();
  let found: Item[];
  if (query) found = await deps.search.items(parseQuery(query), { includeDeleted: false });
  else if (types.size === 0) return [];
  else found = (await Promise.all([...types].map((type) => deps.items.listItems({ type, ...(c.includeDone ? {} : { open: true }) })))).flat();
  return found.filter(wanted).slice(0, COLLECTION_MAX);
}

/** By type, in the registry's order; open first, then newest. */
export function groupCollection(items: Item[]): CollectionView {
  const sections = ITEM_TYPE_IDS.map((type) => ({
    key: type,
    header: ITEM_TYPES[type].plural,
    items: items
      .filter((i) => i.type === type)
      .sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || b.createdAt.localeCompare(a.createdAt)),
  })).filter((s) => s.items.length > 0);
  return { sections, total: items.length };
}

/** "Tareas e Ideas · con «cv»" — what a collection is, in one line. */
export function describeCollection(c: Pick<Collection, 'query' | 'types' | 'includeDone'>): string {
  const names = c.types.map((t) => ITEM_TYPES[t].plural);
  const what = names.length === 0 ? 'Todo' : names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`;
  const parts = [what];
  if (c.query.trim()) parts.push(`con «${c.query.trim()}»`);
  if (c.includeDone) parts.push('incluye lo terminado');
  return parts.join(' · ');
}

/**
 * Relaciones de la hoja de un elemento (bloque 4 v2), sobre repos inyectados: lo relacionado a
 * mano y «Dónde se menciona» (elementos que nombran a este con la búsqueda normal, aún sin
 * relacionar). app/actions/relations.ts lo expone con la sesión.
 */
import type { Item } from '@/lib/db/types';
import type { RelationsRepo } from '@/lib/db/relations';
import { isOpen } from '@/lib/items/itemTypes';
import { normalizeSearch } from '@/lib/search/normalize';
import { parseQuery, type SearchSource } from '@/lib/search/query';
import { UserError } from './result';

export const NO_RELATIONS = 'Falta aplicar la migración 0015 en Supabase (SQL Editor).';
/** Menciones como mucho, y letras mínimas del título para buscarlas (con menos, todo «menciona»). */
export const MENTIONS_MAX = 5;
export const MENTION_MIN_LETTERS = 4;

export type RelationsView = { available: boolean; related: Item[]; mentions: Item[] };

export type RelationsDeps = { relations: RelationsRepo; search: SearchSource };

/** Abiertos primero; dentro de cada grupo, por título. */
export function sortRelated(items: Item[]): Item[] {
  return [...items].sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || a.title.localeCompare(b.title, 'es'));
}

export async function loadRelations(deps: RelationsDeps, itemId: string, title: string): Promise<RelationsView> {
  const available = await deps.relations.available();
  if (!available) return { available, related: [], mentions: [] };
  const related = sortRelated(await deps.relations.relatedItems(itemId));
  const skip = new Set([itemId, ...related.map((i) => i.id)]);
  const letters = normalizeSearch(title).replace(/[^a-z0-9]/g, '').length;
  const mentions =
    letters < MENTION_MIN_LETTERS
      ? []
      : (await deps.search.items(parseQuery(title), { includeDeleted: false }))
          .filter((i) => !skip.has(i.id) && !i.deletedAt)
          .slice(0, MENTIONS_MAX);
  return { available, related, mentions };
}

export async function relate(deps: Pick<RelationsDeps, 'relations'>, itemId: string, otherId: string): Promise<void> {
  if (itemId === otherId) throw new UserError('Un elemento no se puede relacionar consigo mismo.');
  if (!(await deps.relations.available())) throw new UserError(NO_RELATIONS);
  await deps.relations.relate(itemId, otherId);
}

export async function unrelate(deps: Pick<RelationsDeps, 'relations'>, itemId: string, otherId: string): Promise<void> {
  await deps.relations.unrelate(itemId, otherId);
}

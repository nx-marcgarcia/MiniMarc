/**
 * Relaciones entre elementos (0015): dos elementos «van juntos», sin dirección ni tipo. Una fila
 * por par con a_id < b_id, así relacionar A con B o B con A es lo mismo. Sin la migración, leer
 * da vacío y `available()` es false; escribir lanza.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseBackend, type DbBackend } from './backend';
import { rowToItem } from './items';
import { emptyIfTableMissing, isMissingTable } from './missingTable';
import type { Item } from './types';

export interface ItemRelation {
  id: string;
  aId: string;
  bId: string;
  createdAt: string;
}

export interface RelationsRepo {
  /** Ids de los elementos relacionados con `itemId` (en cualquiera de los dos lados). */
  relatedIds(itemId: string): Promise<string[]>;
  /** Los elementos relacionados, sin los de la papelera. */
  relatedItems(itemId: string): Promise<Item[]>;
  /** Idempotente. Lanza si `x` y `y` son el mismo. */
  relate(x: string, y: string): Promise<void>;
  unrelate(x: string, y: string): Promise<void>;
  /** Todas (copia de seguridad). */
  listAll(): Promise<ItemRelation[]>;
  /** False solo cuando la tabla aún no existe (migración 0015 sin aplicar). */
  available(): Promise<boolean>;
}

/** El par en el orden de la tabla. */
export function relationPair(x: string, y: string): { a_id: string; b_id: string } {
  if (x === y) throw new Error('Un elemento no se puede relacionar consigo mismo');
  return x < y ? { a_id: x, b_id: y } : { a_id: y, b_id: x };
}

export function createRelationsRepo(backend: DbBackend): RelationsRepo {
  async function relatedIds(itemId: string) {
    const [asA, asB] = await Promise.all([
      emptyIfTableMissing(backend.select('item_relations', { eq: { a_id: itemId } })),
      emptyIfTableMissing(backend.select('item_relations', { eq: { b_id: itemId } })),
    ]);
    return [...new Set([...asA.map((r) => String(r.b_id)), ...asB.map((r) => String(r.a_id))])];
  }

  return {
    relatedIds,

    async relatedItems(itemId) {
      const ids = await relatedIds(itemId);
      if (ids.length === 0) return [];
      const rows = await backend.select('items', { in: { id: ids }, isNull: ['deleted_at'] });
      return rows.map(rowToItem);
    },

    async relate(x, y) {
      const pair = relationPair(x, y);
      const existing = await backend.select('item_relations', { eq: pair });
      if (existing.length === 0) await backend.insert('item_relations', pair);
    },

    async unrelate(x, y) {
      await backend.remove('item_relations', { eq: relationPair(x, y) });
    },

    async listAll() {
      return (await emptyIfTableMissing(backend.select('item_relations'))).map((r) => ({
        id: String(r.id),
        aId: String(r.a_id),
        bId: String(r.b_id),
        createdAt: String(r.created_at ?? ''),
      }));
    },

    async available() {
      try {
        await backend.select('item_relations', { eq: { id: '00000000-0000-0000-0000-000000000000' } });
        return true;
      } catch (e) {
        if (isMissingTable(e)) return false;
        throw e;
      }
    },
  };
}

export function createSupabaseRelationsRepo(client: SupabaseClient, opts: { userId?: string } = {}): RelationsRepo {
  return createRelationsRepo(createSupabaseBackend(client, opts));
}

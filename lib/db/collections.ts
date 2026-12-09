/**
 * Colecciones guardadas (0018): a named search. Words (optional), types (none = all) and whether
 * finished items count. Reading tolerates the missing migration (empty / unavailable); writing does not.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { ITEM_TYPE_IDS, type ItemTypeId } from '@/lib/items/itemTypes';
import { createSupabaseBackend, type DbBackend, type Row } from './backend';
import { emptyIfTableMissing, isMissingTable } from './missingTable';

export interface Collection {
  id: string;
  name: string;
  query: string;
  types: ItemTypeId[];
  includeDone: boolean;
  pinned: boolean;
  createdAt: string;
}

export type CollectionInput = { name: string; query?: string; types?: string[]; includeDone?: boolean; pinned?: boolean };

export interface CollectionsRepo {
  /** Favourites first, then by name. Empty before 0018. */
  list(): Promise<Collection[]>;
  get(id: string): Promise<Collection | null>;
  create(input: CollectionInput): Promise<Collection>;
  update(id: string, patch: Partial<CollectionInput>): Promise<Collection>;
  remove(id: string): Promise<void>;
  available(): Promise<boolean>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const typeSchema = z.enum(ITEM_TYPE_IDS as [ItemTypeId, ...ItemTypeId[]]);
export const QUERY_MAX = 100;

export function rowToCollection(row: Row): Collection {
  const types = Array.isArray(row.types) ? row.types.filter((t): t is ItemTypeId => typeSchema.safeParse(t).success) : [];
  return {
    id: String(row.id),
    name: String(row.name),
    query: String(row.query ?? ''),
    types,
    includeDone: Boolean(row.include_done),
    pinned: Boolean(row.pinned),
    createdAt: String(row.created_at ?? ''),
  };
}

function toRow(input: Partial<CollectionInput>): Row {
  const row: Row = {};
  if (input.name !== undefined) {
    const name = input.name.trim().replace(/\s+/g, ' ');
    if (!name) throw new Error('El nombre no puede estar vacío');
    row.name = name.slice(0, 80);
  }
  if (input.query !== undefined) row.query = input.query.trim().slice(0, QUERY_MAX);
  if (input.types !== undefined) row.types = [...new Set(input.types.map((t) => typeSchema.parse(t)))];
  if (input.includeDone !== undefined) row.include_done = input.includeDone;
  if (input.pinned !== undefined) row.pinned = input.pinned;
  return row;
}

const order = (a: Collection, b: Collection) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name, 'es');

export function createCollectionsRepo(backend: DbBackend): CollectionsRepo {
  return {
    async list() {
      return (await emptyIfTableMissing(backend.select('collections'))).map(rowToCollection).sort(order);
    },
    async get(id) {
      if (!UUID.test(id)) return null;
      const [row] = await emptyIfTableMissing(backend.select('collections', { eq: { id } }));
      return row ? rowToCollection(row) : null;
    },
    async create(input) {
      return rowToCollection(await backend.insert('collections', { query: '', types: [], include_done: false, pinned: false, ...toRow(input) }));
    },
    async update(id, patch) {
      return rowToCollection(await backend.update('collections', id, { ...toRow(patch), updated_at: new Date().toISOString() }));
    },
    async remove(id) {
      await backend.remove('collections', { eq: { id } });
    },
    async available() {
      try {
        await backend.select('collections', { eq: { id: '00000000-0000-0000-0000-000000000000' } });
        return true;
      } catch (e) {
        if (isMissingTable(e)) return false;
        throw e;
      }
    },
  };
}

export function createSupabaseCollectionsRepo(client: SupabaseClient, opts: { userId?: string } = {}): CollectionsRepo {
  return createCollectionsRepo(createSupabaseBackend(client, opts));
}

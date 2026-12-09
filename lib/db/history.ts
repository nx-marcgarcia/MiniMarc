/**
 * Historial de cambios (0019): written by a database trigger on every content change of an item
 * (the memory backend mirrors it). Reading tolerates the missing migration.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseBackend, type DbBackend, type Row } from './backend';
import { emptyIfTableMissing, isMissingTable } from './missingTable';

/** The columns the trigger records, as in 0019. */
export const HISTORY_COLUMNS = ['title', 'notes', 'status', 'type', 'data', 'due_at', 'has_time', 'tags', 'area', 'archived', 'project_id', 'person_id', 'store_id', 'link', 'deleted_at'] as const;
export type HistoryColumn = (typeof HISTORY_COLUMNS)[number];
export type HistoryChanges = Partial<Record<HistoryColumn, { from: unknown; to: unknown }>>;

export interface HistoryEntry {
  id: string;
  itemId: string;
  at: string;
  changes: HistoryChanges;
}

export const HISTORY_KEEP_DAYS = 180;

export interface HistoryRepo {
  /** Newest first, at most `limit`. Empty before 0019. */
  list(itemId: string, limit?: number): Promise<HistoryEntry[]>;
  get(id: string): Promise<HistoryEntry | null>;
  /** Removes entries older than `days`; returns how many (0 before 0019). */
  purgeOlderThan(days: number, now?: Date): Promise<number>;
  available(): Promise<boolean>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function rowToHistory(row: Row): HistoryEntry {
  return {
    id: String(row.id),
    itemId: String(row.item_id),
    at: String(row.changed_at ?? row.created_at ?? ''),
    changes: (row.changes && typeof row.changes === 'object' ? row.changes : {}) as HistoryChanges,
  };
}

export function createHistoryRepo(backend: DbBackend): HistoryRepo {
  return {
    async list(itemId, limit = 30) {
      if (!UUID.test(itemId)) return [];
      const rows = await emptyIfTableMissing(backend.select('item_history', { eq: { item_id: itemId } }));
      return rows
        .map(rowToHistory)
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, limit);
    },
    async get(id) {
      if (!UUID.test(id)) return null;
      const [row] = await emptyIfTableMissing(backend.select('item_history', { eq: { id } }));
      return row ? rowToHistory(row) : null;
    },
    async purgeOlderThan(days, now = new Date()) {
      try {
        return await backend.remove('item_history', { lt: { changed_at: new Date(now.getTime() - days * 86_400_000).toISOString() } });
      } catch (e) {
        if (isMissingTable(e)) return 0;
        throw e;
      }
    },
    async available() {
      try {
        await backend.select('item_history', { eq: { id: '00000000-0000-0000-0000-000000000000' } });
        return true;
      } catch (e) {
        if (isMissingTable(e)) return false;
        throw e;
      }
    },
  };
}

export function createSupabaseHistoryRepo(client: SupabaseClient, opts: { userId?: string } = {}): HistoryRepo {
  return createHistoryRepo(createSupabaseBackend(client, opts));
}

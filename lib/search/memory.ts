/** Search over the memory backend (tests): the same normalisation as search_text in 0009. */
import type { DbBackend } from '@/lib/db/backend';
import { rowToItem } from '@/lib/db/items';
import { rowToPerson } from '@/lib/db/people';
import { normalizeSearch } from './normalize';
import { matchesAll, RESULTS_MAX, type SearchSource } from './query';

const text = (...parts: unknown[]) => normalizeSearch(parts.map((p) => (typeof p === 'string' ? p : '')).join(' '));

/** The strings of `items.data` at any depth, as search_data_text does in 0016 (numbers and booleans left out). */
export function dataStrings(v: unknown): string[] {
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.flatMap(dataStrings);
  if (v && typeof v === 'object') return Object.values(v).flatMap(dataStrings);
  return [];
}

export function createMemorySearch(backend: DbBackend): SearchSource {
  return {
    async items({ terms }, { includeDeleted }) {
      const rows = await backend.select('items', includeDeleted ? {} : { isNull: ['deleted_at'] });
      return rows
        .filter((r) => matchesAll(text(r.title, r.notes, r.source_text, r.author, r.link_title, ...dataStrings(r.data), ...dataStrings(r.tags), r.photo_text), terms))
        .map(rowToItem)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, RESULTS_MAX);
    },
    async people({ terms }) {
      const rows = await backend.select('people');
      return rows.filter((r) => matchesAll(text(r.name, r.notes), terms)).map(rowToPerson).slice(0, RESULTS_MAX);
    },
  };
}

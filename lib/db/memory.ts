import { randomUUID } from 'node:crypto';
import type { DbBackend, Row, TableName, Where } from './backend';
import { CONTENT_COLUMNS } from './contentColumns';
import { HISTORY_COLUMNS } from './history';

function matches(row: Row, where: Where = {}): boolean {
  for (const [k, v] of Object.entries(where.eq ?? {})) if (row[k] !== v) return false;
  for (const [k, v] of Object.entries(where.ieq ?? {})) {
    const cur = row[k];
    if (typeof cur !== 'string' || cur.toLowerCase() !== v.toLowerCase()) return false;
  }
  for (const k of where.isNull ?? []) if (row[k] != null) return false;
  for (const k of where.notNull ?? []) if (row[k] == null) return false;
  for (const [k, v] of Object.entries(where.lt ?? {})) {
    const cur = row[k];
    if (cur == null || Date.parse(String(cur)) >= Date.parse(v)) return false;
  }
  for (const [k, v] of Object.entries(where.gte ?? {})) {
    const cur = row[k];
    if (cur == null || Date.parse(String(cur)) < Date.parse(v)) return false;
  }
  for (const [k, v] of Object.entries(where.in ?? {})) if (!v.includes(row[k])) return false;
  return true;
}

/** Backend en memoria con el mismo contrato que el de Supabase (para tests). */
export function createMemoryBackend(opts: { now?: () => Date } = {}): DbBackend & {
  tables: Record<TableName, Row[]>;
} {
  const now = opts.now ?? (() => new Date());
  const tables: Record<TableName, Row[]> = {
    items: [],
    people: [],
    item_photos: [],
    person_dates: [],
    stores: [],
    item_links: [],
    tags: [],
    capture_log: [],
    resurfacing_events: [],
    projects: [],
    item_relations: [],
    collections: [],
    item_history: [],
  };

  return {
    tables,
    async insert(table, row) {
      const created = now().toISOString();
      const full: Row = { id: randomUUID(), created_at: created, ...(table === 'items' ? { updated_at: row.created_at ?? created } : {}), ...row };
      tables[table].push(full);
      return { ...full };
    },
    async select(table, where) {
      return tables[table].filter((r) => matches(r, where)).map((r) => ({ ...r }));
    },
    async update(table, id, patch) {
      const row = tables[table].find((r) => r.id === id);
      if (!row) throw new Error(`update ${table} ${id}: not found`);
      // Mirrors the items_touch_updated_at trigger (0013): only content moves updated_at.
      const touched =
        table === 'items' && CONTENT_COLUMNS.some((c) => c in patch && JSON.stringify(patch[c]) !== JSON.stringify(row[c]));
      // Mirrors the items_record_history trigger (0019).
      if (table === 'items') {
        const changes: Row = {};
        // Column defaults of the real table, so «missing» and «default» are the same value.
        const DEFAULTS: Row = { data: {}, tags: [], archived: false, has_time: false };
        const value = (c: string, v: unknown) => v ?? DEFAULTS[c] ?? null;
        for (const c of HISTORY_COLUMNS) {
          if (c in patch && JSON.stringify(value(c, patch[c])) !== JSON.stringify(value(c, row[c]))) changes[c] = { from: value(c, row[c]), to: value(c, patch[c]) };
        }
        if (Object.keys(changes).length > 0) tables.item_history.push({ id: randomUUID(), user_id: row.user_id ?? null, item_id: id, changed_at: now().toISOString(), changes });
      }
      Object.assign(row, patch);
      if (touched) row.updated_at = now().toISOString();
      return { ...row };
    },
    async remove(table, where) {
      const before = tables[table].length;
      tables[table] = tables[table].filter((r) => !matches(r, where));
      return before - tables[table].length;
    },
  };
}

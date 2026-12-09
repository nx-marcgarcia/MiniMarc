/**
 * «Restaurar una copia» (Ajustes): only what is missing comes back, under its own id and date;
 * nothing in the app is overwritten. The browser sends the items in small parts (RESTORE_CHUNK).
 */
import type { DbBackend } from '@/lib/db/backend';
import type { RelationsRepo } from '@/lib/db/relations';
import type { StoresRepo } from '@/lib/db/stores';
import { toNewItem, type BackupItem } from '@/lib/restore/backup';
import { afterWrite, type ActionDeps } from './items';

/** Items per request: well under the request size limit even with long notes. */
export const RESTORE_CHUNK = 40;

/** Which of these ids the app already has, in use or in its papelera. */
export async function existingIds(backend: DbBackend, ids: string[]): Promise<string[]> {
  const wanted = new Set(ids);
  const rows = await backend.select('items');
  return rows.map((r) => String(r.id)).filter((id) => wanted.has(id));
}

export type RestoreChunkResult = { restored: string[]; failed: number };

export async function restoreItems(
  deps: Pick<ActionDeps, 'items' | 'people' | 'projects' | 'sync'> & { stores: Pick<StoresRepo, 'listStores'> },
  items: BackupItem[],
): Promise<RestoreChunkResult> {
  const [people, projects, stores] = await Promise.all([
    deps.people.listPeople(),
    deps.projects ? deps.projects.listProjects() : Promise.resolve([]),
    deps.stores.listStores().catch(() => []),
  ]);
  const known = { people: new Set(people.map((p) => p.id)), projects: new Set(projects.map((p) => p.id)), stores: new Set(stores.map((s) => s.id)) };
  const out: RestoreChunkResult = { restored: [], failed: 0 };
  for (const b of items.slice(0, RESTORE_CHUNK)) {
    try {
      const created = await deps.items.createItem(toNewItem(b, known), { id: b.id, ...(b.createdAt && { createdAt: b.createdAt }) });
      // A timed task gets its Calendar event again.
      await afterWrite(deps, created);
      out.restored.push(created.id);
    } catch {
      out.failed++;
    }
  }
  return out;
}

/** The copy's relations between items that exist now (skipped before 0015). */
export async function restoreRelations(relations: RelationsRepo, pairs: { aId: string; bId: string }[]): Promise<number> {
  if (!(await relations.available())) return 0;
  let n = 0;
  for (const p of pairs.slice(0, 500)) {
    try {
      await relations.relate(p.aId, p.bId);
      n++;
    } catch {
      // One of the two is not there: nothing to relate.
    }
  }
  return n;
}

/** «Historial» of the item sheet (0019): read it, and go back to before a change. */
import type { HistoryEntry, HistoryRepo } from '@/lib/db/history';
import type { Item } from '@/lib/db/types';
import { canRestore, restorePatch } from '@/lib/history';
import { afterWrite, type ActionDeps } from './items';
import { UserError } from './result';

export type HistoryView = { available: boolean; entries: HistoryEntry[] };

export async function loadHistory(history: HistoryRepo, itemId: string): Promise<HistoryView> {
  const available = await history.available();
  return { available, entries: available ? await history.list(itemId) : [] };
}

/**
 * Puts back what the item had before this change (only the fields that change touched). The
 * restore is itself a change, so it shows in the history and can be undone the same way.
 */
export async function restoreEntry(deps: Pick<ActionDeps, 'items' | 'sync'> & { history: HistoryRepo }, entryId: string): Promise<Item> {
  const entry = await deps.history.get(entryId);
  if (!entry) throw new UserError('Ese cambio ya no está en el historial.');
  if (!canRestore(entry)) throw new UserError('Ese cambio no se puede deshacer desde aquí.');
  const exists = (await deps.items.listItems()).some((i) => i.id === entry.itemId);
  if (!exists) throw new UserError('Ese elemento ya no existe o está en la papelera.');
  return afterWrite(deps, await deps.items.updateItem(entry.itemId, restorePatch(entry)));
}

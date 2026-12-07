/**
 * Doubles for `app/actions/relations.ts`, mocked for every test file (vitest.config.ts setupFiles):
 * the item sheet loads its relations itself, so any screen with a sheet imports it.
 * By default 0015 is "applied" and nothing is related; a test sets what it needs.
 */
import { vi } from 'vitest';
import type * as relationsModule from '@/app/actions/relations';
import { ok } from '@/lib/actions/result';

export const relationsActions = {
  getRelations: vi.fn<typeof relationsModule.getRelations>(),
  relateItems: vi.fn<typeof relationsModule.relateItems>(),
  unrelateItems: vi.fn<typeof relationsModule.unrelateItems>(),
};

export function resetRelationsActions() {
  for (const fn of Object.values(relationsActions)) fn.mockReset();
  relationsActions.getRelations.mockResolvedValue(ok({ available: true, related: [], mentions: [] }));
  relationsActions.relateItems.mockResolvedValue(ok(undefined));
  relationsActions.unrelateItems.mockResolvedValue(ok(undefined));
}

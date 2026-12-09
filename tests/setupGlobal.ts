import { beforeEach, vi } from 'vitest';
import { projectsActions, resetProjectsActions } from './projectsDoubles';
import { relationsActions, resetRelationsActions } from './relationsDoubles';

vi.mock('@/app/actions/projects', () => projectsActions);
// The item sheet loads «Relacionado» and «Dónde se menciona» itself (0015).
vi.mock('@/app/actions/relations', () => relationsActions);
// Hoy's «Planificar mi día» (no AI), loaded on demand.
vi.mock('@/app/actions/plan', () => ({ planMyDay: vi.fn(), confirmPlan: vi.fn() }));
// …and its «Historial» (0019), loaded on demand.
vi.mock('@/app/actions/history', () => ({ getHistory: vi.fn(async () => ({ ok: true, value: { available: true, entries: [] } })), restoreHistory: vi.fn(async () => ({ ok: true, value: null })) }));
// The item sheet loads the stores of a purchase itself (useStoreOptions), so any screen with a sheet imports this.
vi.mock('@/app/actions/captureFollowUp', () => import('./screens/setup').then((m) => m.followUpActionsModule));
vi.mock('@/app/actions/compras', () => import('./screens/setup').then((m) => m.comprasActionsModule));

beforeEach(() => {
  resetProjectsActions();
  resetRelationsActions();
});

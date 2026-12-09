// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { getHistory, restoreHistory } from '@/app/actions/history';
import { ItemsScreen } from '@/components/items/ItemsScreen';
import { ok } from '@/lib/actions/result';
import { makeItem, renderScreen, router } from './setup';

vi.mock('@/app/actions/items', () => import('./setup').then((m) => m.itemsActionsModule));
vi.mock('@/app/actions/photos', () => ({ addPhoto: vi.fn(), deletePhoto: vi.fn() }));
vi.mock('@/app/actions/search', () => ({ search: vi.fn() }));
vi.mock('@/lib/supabase/browser', () => ({ createClient: vi.fn() }));
vi.mock('next/navigation', () => import('./setup').then((m) => m.navigationModule));

const idea = makeItem({ id: 'i1', type: 'idea', title: 'Blog de viajes', status: 'en_marcha', area: null, data: {} });

test('el historial se carga al pedirlo y «Volver a antes» deshace ese cambio', async () => {
  vi.mocked(getHistory).mockResolvedValue(
    ok({ available: true, entries: [{ id: 'h1', itemId: 'i1', at: '2026-12-08T10:00:00Z', changes: { status: { from: 'semilla', to: 'en_marcha' } } }] }),
  );
  const { user } = renderScreen(<ItemsScreen title="Ideas" today="2026-12-09" sections={[{ key: 'a', items: [idea] }]} />);
  await user.click(screen.getByRole('button', { name: 'Abrir «Blog de viajes»' }));
  expect(getHistory).not.toHaveBeenCalled();
  await user.click(await screen.findByRole('button', { name: 'Ver historial de cambios' }));
  expect(await screen.findByText('Estado: Semilla → En marcha')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Volver a antes: Estado: Semilla → En marcha' }));
  await waitFor(() => expect(restoreHistory).toHaveBeenCalledWith('h1'));
  await waitFor(() => expect(router.refresh).toHaveBeenCalled());
});

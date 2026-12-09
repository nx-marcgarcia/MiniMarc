// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { search, searchSense } from '@/app/actions/search';
import { SearchScreen } from '@/components/buscar/SearchScreen';
import { ok } from '@/lib/actions/result';
import { makeItem, renderScreen } from './setup';

vi.mock('@/app/actions/items', () => import('./setup').then((m) => m.itemsActionsModule));
vi.mock('@/app/actions/photos', () => ({ addPhoto: vi.fn(), deletePhoto: vi.fn() }));
vi.mock('@/app/actions/capture', () => ({ listCapturePeople: vi.fn(async () => ok([])) }));
vi.mock('@/app/actions/search', () => ({ search: vi.fn(), searchSense: vi.fn() }));
vi.mock('@/app/actions/collections', () => ({ createCollection: vi.fn(), updateCollection: vi.fn() }));
vi.mock('@/lib/supabase/browser', () => ({ createClient: vi.fn() }));
vi.mock('next/navigation', () => import('./setup').then((m) => m.navigationModule));

const bano = makeItem({ id: 'b1', type: 'idea', title: 'Reforma del baño', status: 'semilla', area: null, data: {} });
const azulejos = makeItem({ id: 'a1', type: 'compra', title: 'Azulejos blancos', status: 'quiero', area: null, data: { quantity: 1, currency: 'EUR' } });

beforeEach(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.mocked(search).mockResolvedValue(ok({ query: 'obra', total: 1, photos: {}, groups: [{ key: 'ideas', label: 'Ideas', kind: 'items', items: [bano] }] }));
  vi.mocked(searchSense).mockResolvedValue(ok({ items: [azulejos], photos: {} }));
});

test('la búsqueda por significado solo se lanza con el botón, sin repetir lo ya mostrado', async () => {
  const { user } = renderScreen(<SearchScreen />);
  await user.type(screen.getByRole('searchbox'), 'obra');
  expect(await screen.findByText('Reforma del baño')).toBeTruthy();
  expect(searchSense).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Buscar por significado' }));
  expect(await screen.findByText('Por significado')).toBeTruthy();
  expect(screen.getByText('Azulejos blancos')).toBeTruthy();
  expect(searchSense).toHaveBeenCalledWith('obra', ['b1']);
  expect(screen.queryByRole('button', { name: 'Buscar por significado' })).toBeNull();
});

test('con una consulta corta no se ofrece', async () => {
  const { user } = renderScreen(<SearchScreen />);
  await user.type(screen.getByRole('searchbox'), 'ob');
  await waitFor(() => expect(search).toHaveBeenCalled());
  expect(screen.queryByRole('button', { name: 'Buscar por significado' })).toBeNull();
});

test('«Guardar como colección» abre la hoja con la búsqueda ya puesta', async () => {
  const { user } = renderScreen(<SearchScreen />);
  await user.type(screen.getByRole('searchbox'), 'obra');
  await screen.findByText('Reforma del baño');
  await user.click(screen.getByRole('button', { name: 'Guardar como colección' }));
  const dialog = await screen.findByRole('dialog', { name: 'Nueva colección' });
  expect((dialog.querySelector('input[name="name"]') as HTMLInputElement).value).toBe('obra');
  expect((dialog.querySelector('input[name="query"]') as HTMLInputElement).value).toBe('obra');
});

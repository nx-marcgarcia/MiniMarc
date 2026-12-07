// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { ItemsScreen } from '@/components/items/ItemsScreen';
import { ok } from '@/lib/actions/result';
import { search } from '@/app/actions/search';
import { relationsActions } from '../relationsDoubles';
import { itemsActions, makeItem, renderScreen } from './setup';

vi.mock('@/app/actions/items', () => import('./setup').then((m) => m.itemsActionsModule));
vi.mock('@/app/actions/photos', () => ({ addPhoto: vi.fn(), deletePhoto: vi.fn() }));
vi.mock('@/app/actions/search', () => ({ search: vi.fn() }));
vi.mock('@/lib/supabase/browser', () => ({ createClient: vi.fn() }));
vi.mock('next/navigation', () => import('./setup').then((m) => m.navigationModule));

const idea = makeItem({ id: 'i1', type: 'idea', title: 'Blog de viajes', status: 'semilla', area: null, data: {} });
const enlace = makeItem({ id: 'e1', type: 'enlace', title: 'Cómo escribir un blog', status: 'por_ver', area: null, data: {} });
const tarea = makeItem({ id: 't1', type: 'tarea', title: 'Abrir el dominio', area: 'trabajo', status: 'hecha' });

const ui = () => <ItemsScreen title="Ideas" today="2026-12-07" sections={[{ key: 'a', items: [idea] }]} />;

async function openIdea(user: ReturnType<typeof renderScreen>['user']) {
  await user.click(screen.getByRole('button', { name: 'Abrir «Blog de viajes»' }));
  return screen.findByRole('dialog', { name: 'Editar' });
}

test('la hoja enseña lo relacionado con su tipo, área y estado, y «Quitar» lo deshace', async () => {
  relationsActions.getRelations.mockResolvedValue(ok({ available: true, related: [enlace, tarea], mentions: [] }));
  const { user } = renderScreen(ui());
  await openIdea(user);
  expect(relationsActions.getRelations).toHaveBeenCalledWith('i1', 'Blog de viajes');
  expect(await screen.findByText('Cómo escribir un blog')).toBeTruthy();
  expect(screen.getByText('Enlace')).toBeTruthy();
  expect(screen.getByText('Tarea · Trabajo · Hecha')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Quitar «Cómo escribir un blog»' }));
  await waitFor(() => expect(relationsActions.unrelateItems).toHaveBeenCalledWith('i1', 'e1'));
  expect(itemsActions.moveItem).not.toHaveBeenCalled();
});

test('abrir uno relacionado lo enseña en la misma hoja y «Atrás» vuelve', async () => {
  relationsActions.getRelations.mockResolvedValue(ok({ available: true, related: [enlace], mentions: [] }));
  const { user } = renderScreen(ui());
  const dialog = await openIdea(user);
  await user.click(await screen.findByRole('button', { name: 'Abrir «Cómo escribir un blog»' }));
  await waitFor(() => expect((within(dialog).getByLabelText('Título') as HTMLInputElement).value).toBe('Cómo escribir un blog'));
  expect(within(dialog).queryByText('Fotos')).toBeNull();
  await user.click(within(dialog).getByRole('button', { name: 'Atrás' }));
  await waitFor(() => expect((within(dialog).getByLabelText('Título') as HTMLInputElement).value).toBe('Blog de viajes'));
  expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeTruthy();
});

test('«Dónde se menciona» deja relacionar con un toque', async () => {
  relationsActions.getRelations.mockResolvedValue(ok({ available: true, related: [], mentions: [enlace] }));
  const { user } = renderScreen(ui());
  await openIdea(user);
  expect(await screen.findByText('Dónde se menciona')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Relacionar «Cómo escribir un blog»' }));
  await waitFor(() => expect(relationsActions.relateItems).toHaveBeenCalledWith('i1', 'e1'));
});

test('sin la migración 0015 no hay bloque Relacionado', async () => {
  relationsActions.getRelations.mockResolvedValue(ok({ available: false, related: [], mentions: [] }));
  const { user } = renderScreen(ui());
  await openIdea(user);
  await waitFor(() => expect(relationsActions.getRelations).toHaveBeenCalled());
  expect(screen.queryByText('Relacionar con…')).toBeNull();
});

test('el pie dice cuándo se creó', async () => {
  const { user } = renderScreen(ui());
  await openIdea(user);
  expect(screen.getByText(/^Creado /)).toBeTruthy();
});

test('«Relacionar con…» busca (sin el propio ni los ya relacionados) y relaciona el elegido', async () => {
  relationsActions.getRelations.mockResolvedValue(ok({ available: true, related: [tarea], mentions: [] }));
  vi.mocked(search).mockResolvedValue(
    ok({ query: 'blog', total: 3, photos: {}, groups: [{ key: 'ideas', label: 'Ideas', kind: 'items', items: [idea, enlace, tarea] }] }),
  );
  const { user } = renderScreen(ui());
  await openIdea(user);
  await user.click(await screen.findByRole('button', { name: 'Relacionar con…' }));
  await user.type(screen.getByLabelText('Buscar qué relacionar'), 'blog');
  await user.click(await screen.findByRole('button', { name: 'Relacionar con «Cómo escribir un blog»' }));
  expect(screen.queryByRole('button', { name: 'Relacionar con «Blog de viajes»' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Relacionar con «Abrir el dominio»' })).toBeNull();
  await waitFor(() => expect(relationsActions.relateItems).toHaveBeenCalledWith('i1', 'e1'));
  expect(search).toHaveBeenCalledWith('blog', false);
});

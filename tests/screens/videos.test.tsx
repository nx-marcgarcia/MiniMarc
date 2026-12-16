// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { VideosScreen } from '@/components/videos/VideosScreen';
import { ok } from '@/lib/actions/result';
import { videoCategories } from '@/lib/db/videoCategories';
import { makeItem, renderScreen, router } from './setup';

vi.mock('@/app/actions/items', () => import('./setup').then((m) => m.itemsActionsModule));
vi.mock('@/app/actions/photos', () => ({ addPhoto: vi.fn(), deletePhoto: vi.fn() }));
vi.mock('@/lib/supabase/browser', () => ({ createClient: vi.fn() }));
vi.mock('next/navigation', () => import('./setup').then((m) => m.navigationModule));
const retryVideo = vi.fn();
vi.mock('@/app/actions/videos', () => ({ retryVideo: (id: string) => retryVideo(id), saveVideoCategories: vi.fn() }));

beforeEach(() => {
  retryVideo.mockReset();
  retryVideo.mockResolvedValue(ok(makeItem()));
});

const video = (id: string, title: string, created: string, data: Record<string, unknown>, over: Record<string, unknown> = {}) =>
  makeItem({ id, type: 'video', title, status: 'guardado', area: null, createdAt: created, updatedAt: created, data, link: 'https://www.instagram.com/reel/X1/', ...over });

const items = [
  video('bowl', 'Bowl proteico de pollo', '2026-12-10T10:00:00Z', {
    source: 'instagram',
    processing: 'listo',
    category: 'Fit',
    summary: 'Pollo a la airfryer 12 min a 200 °C.',
    isRecipe: true,
    ingredients: ['200 g de pechuga'],
    steps: ['Cortar el pollo', 'Airfryer 12 min'],
    transcript: 'Hoy hacemos un bowl',
    author: 'fitcocina',
  }),
  video('faros', 'Limpiar los faros', '2026-12-12T10:00:00Z', { source: 'youtube', processing: 'listo', category: 'Coche', summary: 'Con pasta de dientes.' }, { link: 'https://www.youtube.com/shorts/abc' }),
  video('nuevo', 'Reel de Instagram', '2026-12-13T10:00:00Z', { source: 'instagram', processing: 'pendiente' }),
  video('roto', 'Short de YouTube', '2026-12-09T10:00:00Z', { source: 'youtube', processing: 'error', processingError: 'La IA ha tardado demasiado' }, { link: 'https://www.youtube.com/shorts/zzz' }),
];

const ui = (openId?: string) => (
  <VideosScreen items={items} photos={{ bowl: [{ id: 'p', url: 'https://storage/bowl.jpg', width: null, height: null }] }} categories={videoCategories([])} openId={openId} />
);

test('tarjetas con portada, lo más nuevo primero, con su resumen, categoría y lo que se está procesando', () => {
  const { container } = renderScreen(ui());
  expect(screen.getByText('Pollo a la airfryer 12 min a 200 °C.')).toBeTruthy();
  expect(screen.getByText('Fit · Instagram · @fitcocina')).toBeTruthy();
  const titles = [...container.querySelectorAll('.app-videos__title')].map((e) => e.textContent);
  expect(titles).toEqual(['Reel de Instagram', 'Limpiar los faros', 'Bowl proteico de pollo', 'Short de YouTube']);
  expect(container.querySelector('img[src="https://storage/bowl.jpg"]')).not.toBeNull();
  expect(screen.getByText('Procesando…')).toBeTruthy();
  expect(screen.getByText('No se pudo procesar')).toBeTruthy();
});

test('filtra por categoría y busca por lo que se dice', async () => {
  const { user, container } = renderScreen(ui());
  await user.click(screen.getByRole('button', { name: 'Coche' }));
  expect([...container.querySelectorAll('.app-videos__title')].map((e) => e.textContent)).toEqual(['Limpiar los faros']);
  await user.click(screen.getByRole('button', { name: 'Todas' }));
  await user.type(screen.getByRole('searchbox', { name: 'Buscar en vídeos' }), 'pechuga');
  expect([...container.querySelectorAll('.app-videos__title')].map((e) => e.textContent)).toEqual(['Bowl proteico de pollo']);
});

test('la ficha enseña el resumen, los ingredientes, los pasos y el vídeo', async () => {
  const { user } = renderScreen(ui());
  await user.click(screen.getByRole('button', { name: /Bowl proteico de pollo/ }));
  const sheet = within(await screen.findByRole('dialog'));
  expect(sheet.getByText('Pollo a la airfryer 12 min a 200 °C.')).toBeTruthy();
  expect(screen.getByText('200 g de pechuga')).toBeTruthy();
  expect(screen.getByText('Airfryer 12 min')).toBeTruthy();
  // The player only loads when asked for; the header shows the author and the category.
  expect(screen.queryByTitle('Vídeo: Bowl proteico de pollo')).toBeNull();
  expect(screen.getByText('@fitcocina')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Ver el vídeo' }));
  expect(screen.getByTitle('Vídeo: Bowl proteico de pollo').getAttribute('src')).toBe('https://www.instagram.com/reel/X1/embed/');
  expect(screen.getByText('Transcripción completa')).toBeTruthy();
  expect((screen.getByRole('combobox', { name: 'Categoría' }) as HTMLSelectElement).value).toBe('Fit');
  expect(screen.getByRole('button', { name: 'Lo he probado' })).toBeTruthy();
});

test('?item= abre la ficha, y «Reintentar» lo vuelve a procesar', async () => {
  const { user } = renderScreen(ui('roto'));
  expect(await screen.findByText('La IA ha tardado demasiado')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Reintentar' }));
  await waitFor(() => expect(retryVideo).toHaveBeenCalledWith('roto'));
  await waitFor(() => expect(router.refresh).toHaveBeenCalled());
});

test('sin vídeos, explica cómo guardarlos', () => {
  renderScreen(<VideosScreen items={[]} photos={{}} categories={videoCategories([])} />);
  expect(screen.getByText(/Comparte un reel de Instagram/)).toBeTruthy();
});

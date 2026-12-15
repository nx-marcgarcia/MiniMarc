import { describe, expect, it } from 'vitest';
import type { Item } from '@/lib/db/types';
import { retryVideos, VIDEO_RETRY_CAP, videosToRetry, requeueVideo } from '@/lib/videos/retry';
import { saveVideo } from '@/lib/videos/save';
import { parseVideoUrl } from '@/lib/videos/url';
import { NOW, processSetup } from './fakes';

const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const video = (id: string, updatedAt: string, data: Record<string, unknown>, over: Partial<Item> = {}) =>
  ({ id, type: 'video', area: null, deletedAt: null, archived: false, updatedAt, data, ...over }) as Item;

describe('videosToRetry', () => {
  it('pendientes de hace más de 15 min y errores con menos de 3 intentos, los más antiguos primero', () => {
    const list = [
      video('fresh', ago(10), { processing: 'pendiente', attempts: 1 }),
      video('stuck', ago(20), { processing: 'pendiente', attempts: 1 }),
      video('failed', ago(60), { processing: 'error', attempts: 2 }),
      video('tired', ago(60), { processing: 'error', attempts: 3 }),
      video('ok', ago(60), { processing: 'listo', attempts: 1 }),
      video('work', ago(60), { processing: 'error', attempts: 0 }, { area: 'trabajo' }),
      video('arch', ago(60), { processing: 'error', attempts: 0 }, { archived: true }),
      { ...video('task', ago(60), { processing: 'error' }), type: 'tarea' } as Item,
    ];
    expect(videosToRetry(list, NOW).map((i) => i.id)).toEqual(['failed', 'stuck']);
  });

  it('como mucho 3 por pasada', () => {
    const list = Array.from({ length: 5 }, (_, n) => video(`v${n}`, ago(30 + n), { processing: 'error', attempts: 0 }));
    expect(videosToRetry(list, NOW)).toHaveLength(VIDEO_RETRY_CAP);
  });
});

describe('retryVideos', () => {
  it('procesa los que tocan y dice cuántos', async () => {
    const s = processSetup();
    const { item } = await saveVideo(s.items, parseVideoUrl('https://youtube.com/shorts/abc')!, { origin: 'web' });
    await s.items.updateItem(item.id, { data: { ...item.data, processing: 'error', attempts: 1 } });
    s.deps.now = () => new Date(NOW.getTime() + 60 * 60_000);
    expect(await retryVideos(s.deps)).toBe(1);
    const [done] = await s.items.listItems({ type: 'video' });
    expect(done.data).toMatchObject({ processing: 'listo', attempts: 2 });
  });
});

describe('requeueVideo («Reintentar»)', () => {
  it('lo vuelve a poner pendiente sin el error, aunque haya agotado los intentos', async () => {
    const s = processSetup();
    const { item } = await saveVideo(s.items, parseVideoUrl('https://youtube.com/shorts/abc')!, { origin: 'web' });
    await s.items.updateItem(item.id, { data: { ...item.data, processing: 'error', processingError: 'x', attempts: 3 } });
    const again = await requeueVideo(s.items, item.id);
    expect(again.data).toEqual({ source: 'youtube', processing: 'pendiente', attempts: 3 });
  });

  it('un vídeo ya listo o que no es vídeo no se toca', async () => {
    const s = processSetup();
    const note = await s.items.createItem({ type: 'nota', title: 'n' });
    await expect(requeueVideo(s.items, note.id)).rejects.toThrow('Este vídeo ya no existe');
  });
});

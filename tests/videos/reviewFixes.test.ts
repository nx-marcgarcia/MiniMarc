import { describe, expect, it } from 'vitest';
import { createItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import type { Item } from '@/lib/db/types';
import { handleVideoIngest } from '@/lib/videos/ingest';
import { LOGIN_ERROR, processVideo } from '@/lib/videos/process';
import { retryVideos, videosToRetry } from '@/lib/videos/retry';
import { saveVideo } from '@/lib/videos/save';
import { withVideoProcessing } from '@/lib/videos/schedule';
import { parseVideoUrl } from '@/lib/videos/url';
import { NOW, processSetup } from './fakes';

const later = (min: number) => new Date(NOW.getTime() + min * 60_000);

describe('C1: un enlace que no es de vídeo no se reintenta', () => {
  it('queda en error con los intentos agotados', async () => {
    const s = processSetup();
    const odd = await s.items.createItem({ type: 'video', title: 'Raro', link: 'https://example.com/v' });
    await processVideo(s.deps, odd.id);
    const items = await s.items.listItems({ type: 'video' });
    expect(videosToRetry(items, later(60))).toEqual([]);
    expect(s.notices).toHaveLength(1);
  });
});

describe('C2: Instagram movido a mano y workflows que no responden', () => {
  it('normaliza el enlace antes de mandarlo a GitHub', async () => {
    const s = processSetup();
    const sent: (string | null)[] = [];
    s.deps.dispatch = async (item) => void sent.push(item.link);
    const moved = await s.items.createItem({ type: 'video', title: 'Receta', link: 'https://www.instagram.com/p/X1/?igsh=abc' });
    await processVideo(s.deps, moved.id);
    expect(sent).toEqual(['https://www.instagram.com/reel/X1/']);
    const [now] = await s.items.listItems({ type: 'video' });
    expect(now.link).toBe('https://www.instagram.com/reel/X1/');
  });

  it('un pendiente que ya agotó sus intentos pasa a error en vez de volver a GitHub', async () => {
    const s = processSetup();
    const { item } = await saveVideo(s.items, parseVideoUrl('https://www.instagram.com/reel/X1/')!, { origin: 'web' });
    await s.items.updateItem(item.id, { data: { ...item.data, processing: 'pendiente', attempts: 3 } });
    s.deps.now = () => later(60);
    await retryVideos(s.deps);
    expect(s.dispatched).toEqual([]);
    const [done] = await s.items.listItems({ type: 'video' });
    expect(done.data).toMatchObject({ processing: 'error' });
    expect(videosToRetry([done], later(200))).toEqual([]);
  });
});

describe('I1: editar un vídeo pendiente no lo vuelve a procesar', () => {
  function setup() {
    const scheduled: string[] = [];
    const repo = withVideoProcessing(createItemsRepo(createMemoryBackend({ now: () => NOW }), { now: () => NOW }), (i: Item) => void scheduled.push(i.id));
    return { repo, scheduled };
  }

  it('guardar la hoja (manda type: video) con el vídeo pendiente no programa otro procesado', async () => {
    const { repo, scheduled } = setup();
    const v = await repo.createItem({ type: 'video', title: 'Reel', link: 'https://www.instagram.com/reel/X1/' });
    await repo.updateItem(v.id, { type: 'video', title: 'Bowl', data: { ...v.data, category: 'Fit' } });
    expect(scheduled).toEqual([v.id]);
  });

  it('volver a pendiente desde error sí lo programa', async () => {
    const { repo, scheduled } = setup();
    const v = await repo.createItem({ type: 'video', title: 'Reel', link: 'https://www.instagram.com/reel/X1/' });
    const failed = await repo.updateItem(v.id, { data: { ...v.data, processing: 'error' } });
    await repo.updateItem(v.id, { data: { ...failed.data, processing: 'pendiente' } });
    expect(scheduled).toEqual([v.id, v.id]);
  });
});

describe('I2 e I3: ingest', () => {
  function ingestSetup() {
    const s = processSetup();
    const deps = { secret: 'x', process: s.deps, after: () => {} };
    const post = (body: unknown) => handleVideoIngest(new Request('https://a/api/videos/ingest', { method: 'POST', headers: { Authorization: 'Bearer x' }, body: JSON.stringify(body) }), deps);
    return { ...s, post };
  }

  it('un reel en error no acepta resultados tardíos', async () => {
    const s = ingestSetup();
    const { item } = await saveVideo(s.items, parseVideoUrl('https://www.instagram.com/reel/X1/')!, { origin: 'web' });
    await s.items.updateItem(item.id, { data: { ...item.data, processing: 'error' } });
    expect((await s.post({ itemId: item.id, ok: true, fileUri: 'https://g/f', mimeType: 'video/mp4' })).status).toBe(404);
  });

  it('el mismo reel con la sesión caducada avisa una sola vez y el cron no lo reintenta', async () => {
    const s = ingestSetup();
    const { item } = await saveVideo(s.items, parseVideoUrl('https://www.instagram.com/reel/X1/')!, { origin: 'web' });
    await s.post({ itemId: item.id, ok: false, reason: 'login' });
    const [failed] = await s.items.listItems({ type: 'video' });
    expect(failed.data.processingError).toBe(LOGIN_ERROR);
    // Marc pulsa Reintentar: vuelve a pendiente y la sesión sigue caducada.
    await s.items.updateItem(item.id, { data: { ...failed.data, processing: 'pendiente' } });
    await s.post({ itemId: item.id, ok: false, reason: 'login' });
    expect(s.notices.map((n) => n.kind)).toEqual(['cookies']);
    expect(videosToRetry(await s.items.listItems({ type: 'video' }), later(60))).toEqual([]);
  });
});

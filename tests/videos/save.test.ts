import { describe, expect, it } from 'vitest';
import { createItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { saveVideo } from '@/lib/videos/save';
import { parseVideoUrl } from '@/lib/videos/url';

const NOW = new Date('2026-12-14T10:00:00.000Z');
const repo = () => createItemsRepo(createMemoryBackend({ now: () => NOW }), { now: () => NOW });

describe('saveVideo', () => {
  it('crea un vídeo pendiente, Personal, con la URL limpia', async () => {
    const items = repo();
    const { item, existing } = await saveVideo(items, parseVideoUrl('https://www.instagram.com/reel/X1/?igsh=1')!, { origin: 'siri', sourceText: 'https://www.instagram.com/reel/X1/?igsh=1' });
    expect(existing).toBe(false);
    expect(item).toMatchObject({
      type: 'video',
      title: 'Reel de Instagram',
      link: 'https://www.instagram.com/reel/X1/',
      area: null,
      status: 'guardado',
      data: { source: 'instagram', processing: 'pendiente', attempts: 0 },
    });
  });

  it('el mismo vídeo otra vez (con otros parámetros) devuelve el que había, sin crear otro', async () => {
    const items = repo();
    const first = await saveVideo(items, parseVideoUrl('https://youtube.com/shorts/abc?si=1')!, { origin: 'web' });
    const again = await saveVideo(items, parseVideoUrl('https://m.youtube.com/shorts/abc?si=2')!, { origin: 'web' });
    expect(first.item.title).toBe('Short de YouTube');
    expect(again).toMatchObject({ existing: true, item: { id: first.item.id } });
    expect(await items.listItems({ type: 'video' })).toHaveLength(1);
  });

  it('uno borrado no cuenta: se guarda de nuevo', async () => {
    const items = repo();
    const first = await saveVideo(items, parseVideoUrl('https://youtube.com/shorts/abc')!, { origin: 'web' });
    await items.softDeleteItem(first.item.id);
    const again = await saveVideo(items, parseVideoUrl('https://youtube.com/shorts/abc')!, { origin: 'web' });
    expect(again.existing).toBe(false);
  });
});

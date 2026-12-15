import { describe, expect, it } from 'vitest';
import { createItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import type { Item } from '@/lib/db/types';
import { withVideoProcessing } from '@/lib/videos/schedule';

function setup() {
  const scheduled: string[] = [];
  const repo = withVideoProcessing(createItemsRepo(createMemoryBackend()), (item: Item) => scheduled.push(item.id));
  return { repo, scheduled };
}

describe('withVideoProcessing', () => {
  it('un vídeo nuevo se procesa; otro tipo no', async () => {
    const { repo, scheduled } = setup();
    const v = await repo.createItem({ type: 'video', title: 'Reel', link: 'https://www.instagram.com/reel/X1/' });
    await repo.createItem({ type: 'nota', title: 'n' });
    expect(scheduled).toEqual([v.id]);
  });

  it('«Mover a → Vídeo» y «Reintentar» lo procesan; editar el título no', async () => {
    const { repo, scheduled } = setup();
    const e = await repo.createItem({ type: 'enlace', title: 'Receta', link: 'https://youtu.be/abc' });
    await repo.updateItem(e.id, { type: 'video' });
    expect(scheduled).toEqual([e.id]);
    await repo.updateItem(e.id, { title: 'Receta larga' });
    expect(scheduled).toHaveLength(1);
    const failed = await repo.updateItem(e.id, { data: { processing: 'error', attempts: 3 } });
    await repo.updateItem(failed.id, { data: { ...failed.data, processing: 'pendiente' } });
    expect(scheduled).toEqual([e.id, e.id]);
  });

  it('nunca uno de Trabajo, y un fallo al programar no rompe el guardado', async () => {
    const repo = withVideoProcessing(createItemsRepo(createMemoryBackend()), () => {
      throw new Error('boom');
    });
    await expect(repo.createItem({ type: 'video', title: 'x', area: 'trabajo' })).resolves.toBeTruthy();
    await expect(repo.createItem({ type: 'video', title: 'y' })).resolves.toBeTruthy();
    const { repo: r2, scheduled } = setup();
    await r2.createItem({ type: 'video', title: 'x', area: 'trabajo' });
    expect(scheduled).toEqual([]);
  });
});

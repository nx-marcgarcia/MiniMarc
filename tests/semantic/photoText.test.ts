import { beforeEach, describe, expect, it } from 'vitest';
import type { AiProvider } from '@/lib/ai/provider';
import { createMemoryEmbeddingStore } from '@/lib/db/embeddings';
import { createItemsRepo, type ItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { createPhotosRepo } from '@/lib/db/photos';
import { createProjectsRepo } from '@/lib/db/projects';
import { cleanPhotoText, forgetPhotoText, NO_TEXT, readPhotoTexts } from '@/lib/semantic/photoText';
import { deletePhoto } from '@/lib/photos/actions';
import { brainUpkeep } from '@/lib/semantic/upkeep';
import { fakeEmbedder } from './fakeEmbedder';

let backend: ReturnType<typeof createMemoryBackend>;
let items: ItemsRepo;
let seen: string[];
const NOW = new Date('2026-12-07T10:00:00Z');

/** Answers with the text "printed" in the fake image. */
const ai: Pick<AiProvider, 'generateText'> = {
  async generateText(_prompt, opts) {
    seen.push(opts?.image?.data ?? '');
    return opts?.image?.data ?? '';
  },
};
const read = async (path: string) => ({ mimeType: 'image/webp', data: path.includes('vacia') ? NO_TEXT : `texto de ${path}` });

beforeEach(() => {
  backend = createMemoryBackend({ now: () => NOW });
  items = createItemsRepo(backend);
  seen = [];
});

const deps = (work = new Set<string>()) => ({ backend, items, workProjectIds: async () => work, read, ai, now: () => NOW });

describe('texto de las fotos', () => {
  it('lee las fotos sin leer, junta su texto en el elemento y las marca', async () => {
    const photos = createPhotosRepo(backend);
    const ticket = await items.createItem({ type: 'compra', title: 'Ticket' });
    await photos.addPhoto({ itemId: ticket.id, path: 'u/t/1.webp', width: 10, height: 10 });
    await photos.addPhoto({ itemId: ticket.id, path: 'u/t/2.webp', width: 10, height: 10 });
    expect(await readPhotoTexts(deps())).toBe(2);
    const [after] = await items.listItems({ type: 'compra' });
    expect(after.photoText).toContain('texto de u/t/1.webp');
    expect(after.photoText).toContain('texto de u/t/2.webp');
    expect(backend.tables.item_photos.every((p) => p.text_read_at === NOW.toISOString())).toBe(true);
    expect(await readPhotoTexts(deps())).toBe(0);
  });

  it('una foto sin texto se marca leída sin tocar el elemento', async () => {
    const nota = await items.createItem({ type: 'nota', title: 'Paisaje' });
    await createPhotosRepo(backend).addPhoto({ itemId: nota.id, path: 'u/n/vacia.webp', width: 10, height: 10 });
    expect(await readPhotoTexts(deps())).toBe(1);
    expect((await items.listItems({ type: 'nota' }))[0].photoText).toBeNull();
    expect(cleanPhotoText(` ${NO_TEXT} `)).toBe('');
  });

  it('nunca manda a la IA una foto de Trabajo (por área o por proyecto)', async () => {
    const photos = createPhotosRepo(backend);
    const a = await items.createItem({ type: 'tarea', title: 'Pizarra', area: 'trabajo' });
    const b = await items.createItem({ type: 'nota', title: 'Acta', projectId: 'pw' });
    await photos.addPhoto({ itemId: a.id, path: 'u/a/1.webp', width: 1, height: 1 });
    await photos.addPhoto({ itemId: b.id, path: 'u/b/1.webp', width: 1, height: 1 });
    expect(await readPhotoTexts(deps(new Set(['pw'])))).toBe(0);
    expect(seen).toEqual([]);
  });

  it('antes de la migración 0017 no hace nada', async () => {
    const broken = { ...backend, select: async () => Promise.reject(new Error('column item_photos.text_read_at does not exist')) };
    expect(await readPhotoTexts({ ...deps(), backend: broken })).toBe(0);
  });
});

describe('borrar una foto', () => {
  it('quita el texto del elemento y vuelve a leer las fotos que quedan', async () => {
    const photos = createPhotosRepo(backend);
    const item = await items.createItem({ type: 'compra', title: 'Ticket' });
    const one = await photos.addPhoto({ itemId: item.id, path: 'u/t/1.webp', width: 1, height: 1 });
    await photos.addPhoto({ itemId: item.id, path: 'u/t/2.webp', width: 1, height: 1 });
    await readPhotoTexts(deps());
    await deletePhoto({ userId: 'u', photos, storage: { upload: async () => {}, remove: async () => {}, sign: async () => new Map() }, forgetText: (id) => forgetPhotoText({ backend, items }, id) }, one.id);
    expect((await items.listItems({ type: 'compra' }))[0].photoText).toBeNull();
    expect(await readPhotoTexts(deps())).toBe(1);
    const after = (await items.listItems({ type: 'compra' }))[0].photoText ?? '';
    expect(after).toContain('u/t/2.webp');
    expect(after).not.toContain('u/t/1.webp');
  });
});

describe('pasada del cron', () => {
  it('lee las fotos antes de indexar, así el vector incluye su texto', async () => {
    const item = await items.createItem({ type: 'nota', title: 'Garantía' });
    await createPhotosRepo(backend).addPhoto({ itemId: item.id, path: 'u/g/1.webp', width: 1, height: 1 });
    const embedder = fakeEmbedder();
    const r = await brainUpkeep({ ...deps(), projects: createProjectsRepo(backend), store: createMemoryEmbeddingStore(), embedder });
    expect(r).toEqual({ photosRead: 1, embedded: 1, failed: false });
    expect(embedder.calls[0].texts[0]).toContain('Texto de las fotos: texto de u/g/1.webp');
  });

  it('si la IA falla con las fotos, igualmente indexa', async () => {
    await items.createItem({ type: 'nota', title: 'Algo' });
    const item = await items.createItem({ type: 'nota', title: 'Con foto' });
    await createPhotosRepo(backend).addPhoto({ itemId: item.id, path: 'u/x/1.webp', width: 1, height: 1 });
    const failing = { generateText: async () => Promise.reject(new Error('Tope diario')) };
    const r = await brainUpkeep({ ...deps(), ai: failing, projects: createProjectsRepo(backend), store: createMemoryEmbeddingStore(), embedder: fakeEmbedder() });
    expect(r).toMatchObject({ photosRead: 0, embedded: 2, failed: true });
  });
});

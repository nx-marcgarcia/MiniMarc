import { beforeEach, describe, expect, it } from 'vitest';
import { existingIds, restoreItems, restoreRelations } from '@/lib/actions/restore';
import { createItemsRepo, type ItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { createPeopleRepo } from '@/lib/db/people';
import { createProjectsRepo } from '@/lib/db/projects';
import { createRelationsRepo } from '@/lib/db/relations';
import { createStoresRepo } from '@/lib/db/stores';
import { collectExport, serializeExport } from '@/lib/export/serialize';
import { parseBackup, planRestore } from '@/lib/restore/backup';

let backend: ReturnType<typeof createMemoryBackend>;
let items: ItemsRepo;

beforeEach(() => {
  backend = createMemoryBackend();
  items = createItemsRepo(backend);
});

const deps = () => ({ items, people: createPeopleRepo(backend), projects: createProjectsRepo(backend), stores: createStoresRepo(backend) });
const exportNow = async (b = backend) => JSON.parse(serializeExport(await collectExport({ backend: b, settings: async () => ({ digestHour: 9, tz: 'Europe/Madrid', weeklyDigest: 'off' as never }), tokens: async () => [] }), 'json'));

describe('restaurar una copia', () => {
  it('prueba de ida y vuelta: lo exportado vuelve igual en una app vacía, con su id, fecha, estado y campos', async () => {
    const a = await items.createItem({ type: 'idea', title: 'Blog', status: 'explorando', data: { nextStep: 'Elegir nombre' }, tags: ['web'] }, { createdAt: '2026-01-02T10:00:00.000Z' });
    const b = await items.createItem({ type: 'tarea', title: 'Llamar', area: 'personal' });
    const gone = await items.createItem({ type: 'nota', title: 'Borrada' });
    await items.softDeleteItem(gone.id);
    await createRelationsRepo(backend).relate(a.id, b.id);
    const backup = parseBackup(await exportNow());
    expect(backup.deleted).toBe(1);

    // A fresh app: nothing there yet.
    backend = createMemoryBackend();
    items = createItemsRepo(backend);
    const plan = planRestore(backup, new Set(await existingIds(backend, backup.items.map((i) => i.id))));
    expect(plan.missing.map((i) => i.title).sort()).toEqual(['Blog', 'Llamar']);
    const r = await restoreItems(deps(), plan.missing);
    expect(r).toEqual({ restored: expect.arrayContaining([a.id, b.id]), failed: 0 });
    expect(await restoreRelations(createRelationsRepo(backend), plan.relations)).toBe(1);
    const back = (await items.listItems()).find((i) => i.id === a.id)!;
    expect(back).toMatchObject({ title: 'Blog', status: 'explorando', data: { nextStep: 'Elegir nombre' }, tags: ['web'], createdAt: '2026-01-02T10:00:00.000Z' });
  });

  it('solo recupera lo que falta y nunca cambia lo que ya está', async () => {
    const keep = await items.createItem({ type: 'nota', title: 'Original' });
    const backup = parseBackup(await exportNow());
    await items.updateItem(keep.id, { title: 'Editada después' });
    const plan = planRestore(backup, new Set(await existingIds(backend, backup.items.map((i) => i.id))));
    expect(plan).toMatchObject({ present: 1, missing: [] });
    await restoreItems(deps(), backup.items);
    expect((await items.listItems())[0].title).toBe('Editada después');
  });

  it('una persona, un proyecto o una tienda que ya no existen se quedan fuera, sin perder el elemento', async () => {
    const backup = parseBackup({
      items: [{ id: '11111111-1111-4111-8111-111111111111', type: 'regalo', title: 'Libro para Ana', status: 'idea', personId: '22222222-2222-4222-8222-222222222222', projectId: 'p', storeId: 's', data: {} }],
    });
    const r = await restoreItems(deps(), backup.items);
    expect(r.failed).toBe(0);
    expect((await items.listItems())[0]).toMatchObject({ title: 'Libro para Ana', personId: null, projectId: null, storeId: null });
  });

  it('avisa de las fotos que la copia no trae y rechaza lo que no es una copia', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const backup = parseBackup({ items: [{ id, type: 'nota', title: 'Ticket' }, { id: 'x', type: 'nota', title: 'Mal' }], photos: [{ itemId: id, path: 'u/1.webp' }, { itemId: id, path: 'u/2.webp' }], photoFiles: { 'u/1.webp': { mimeType: 'image/webp', data: 'AA==' } } });
    expect(backup.invalid).toBe(1);
    expect(planRestore(backup, new Set())).toMatchObject({ photos: [{ path: 'u/1.webp' }], photosWithoutImage: 1 });
    expect(() => parseBackup({ hola: 1 })).toThrow(/no es una copia/);
  });
});

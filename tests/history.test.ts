import { beforeEach, describe, expect, it } from 'vitest';
import { loadHistory, restoreEntry } from '@/lib/actions/history';
import { createHistoryRepo, type HistoryRepo } from '@/lib/db/history';
import { createItemsRepo, type ItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { canRestore, describeChanges, restorePatch } from '@/lib/history';

let backend: ReturnType<typeof createMemoryBackend>;
let items: ItemsRepo;
let history: HistoryRepo;
let clock = new Date('2026-12-09T10:00:00Z');

beforeEach(() => {
  clock = new Date('2026-12-09T10:00:00Z');
  backend = createMemoryBackend({ now: () => clock });
  items = createItemsRepo(backend, { now: () => clock });
  history = createHistoryRepo(backend);
});

const tick = () => (clock = new Date(clock.getTime() + 60_000));

describe('historial de cambios', () => {
  it('apunta solo lo que cambia del contenido, lo más nuevo primero', async () => {
    const idea = await items.createItem({ type: 'idea', title: 'Blog' });
    tick();
    await items.updateItem(idea.id, { title: 'Blog de viajes' });
    tick();
    await items.updateItem(idea.id, { status: 'en_marcha' });
    tick();
    await items.updateItem(idea.id, { linkSite: 'x.es' }); // technical: not recorded
    const { available, entries } = await loadHistory(history, idea.id);
    expect(available).toBe(true);
    expect(entries.map((e) => describeChanges(e.changes, 'idea'))).toEqual([['Estado: Semilla → En marcha'], ['Título: «Blog» → «Blog de viajes»']]);
  });

  it('deshacer una clasificación equivocada devuelve tipo, estado y campos a la vez', async () => {
    const t = await items.createItem({ type: 'tarea', title: 'Trabajar en el blog', area: 'personal', data: { estimateMin: 30 } });
    tick();
    await items.updateItem(t.id, { type: 'idea' });
    const [entry] = await history.list(t.id);
    expect(describeChanges(entry.changes, 'idea')).toContain('Lista: Tareas → Ideas');
    tick();
    const back = await restoreEntry({ items, history }, entry.id);
    expect(back).toMatchObject({ type: 'tarea', status: 'pendiente', data: { estimateMin: 30 } });
    // The restore is a change too, so it can be undone the same way.
    expect((await history.list(t.id))[0].changes.type).toEqual({ from: 'idea', to: 'tarea' });
  });

  it('las notas y el archivado vuelven; la papelera no se deshace desde aquí', async () => {
    const n = await items.createItem({ type: 'nota', title: 'Wifi', notes: 'clave 1234' });
    tick();
    await items.updateItem(n.id, { notes: null, archived: true });
    const [entry] = await history.list(n.id);
    expect(restorePatch(entry)).toEqual({ notes: 'clave 1234', archived: false });
    tick();
    await items.softDeleteItem(n.id);
    const [trash] = await history.list(n.id);
    expect(describeChanges(trash.changes, 'nota')).toEqual(['A la papelera']);
    expect(canRestore(trash)).toBe(false);
    await expect(restoreEntry({ items, history }, entry.id)).rejects.toThrow(/papelera/);
  });

  it('se purga lo de más de 180 días; sin la migración 0019 no hay historial', async () => {
    const n = await items.createItem({ type: 'nota', title: 'A' });
    await items.updateItem(n.id, { title: 'B' });
    expect(await history.purgeOlderThan(180, new Date('2027-07-01T00:00:00Z'))).toBe(1);
    const missing = createHistoryRepo({ ...backend, select: async () => Promise.reject(new Error('Could not find the table public.item_history')) });
    expect(await loadHistory(missing, n.id)).toEqual({ available: false, entries: [] });
  });
});

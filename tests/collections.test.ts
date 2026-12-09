import { beforeEach, describe, expect, it } from 'vitest';
import { collectionFromForm, createCollection, NO_COLLECTIONS } from '@/lib/actions/collections';
import { collectionItems, describeCollection, groupCollection } from '@/lib/collections';
import { createCollectionsRepo, type CollectionsRepo } from '@/lib/db/collections';
import { createItemsRepo, type ItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { createMemorySearch } from '@/lib/search/memory';

let backend: ReturnType<typeof createMemoryBackend>;
let items: ItemsRepo;
let repo: CollectionsRepo;

beforeEach(() => {
  backend = createMemoryBackend();
  items = createItemsRepo(backend);
  repo = createCollectionsRepo(backend);
});

const form = (fields: Record<string, string | string[]>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) fd.append(k, x);
  return fd;
};

describe('colecciones: guardar', () => {
  it('lee el formulario: nombre, palabras, tipos marcados y los interruptores', () => {
    expect(collectionFromForm(form({ name: ' Todo lo del CV ', query: 'cv', types: ['tarea', 'nota', 'inventado'], includeDone: 'on' }))).toEqual({
      name: 'Todo lo del CV',
      query: 'cv',
      types: ['tarea', 'nota'],
      includeDone: true,
      pinned: false,
    });
    expect(() => collectionFromForm(form({ name: '' }))).toThrow(/nombre/);
    expect(() => collectionFromForm(form({ name: 'Nada' }))).toThrow(/al menos un tipo/);
  });

  it('las favoritas primero y luego por nombre; el nombre no se repite', async () => {
    await createCollection(repo, form({ name: 'Zapatos', types: 'compra' }));
    await createCollection(repo, form({ name: 'Lecturas', types: 'libro', pinned: 'on' }));
    await createCollection(repo, form({ name: 'Arte', query: 'pintura' }));
    expect((await repo.list()).map((c) => c.name)).toEqual(['Lecturas', 'Arte', 'Zapatos']);
  });

  it('sin la migración 0018 lo dice y la lista sale vacía', async () => {
    const off = { ...repo, available: async () => false };
    await expect(createCollection(off, form({ name: 'X', types: 'idea' }))).rejects.toThrow(NO_COLLECTIONS);
    const missing = createCollectionsRepo({ ...backend, select: async () => Promise.reject(new Error('Could not find the table public.collections')) });
    expect(await missing.list()).toEqual([]);
    expect(await missing.available()).toBe(false);
  });
});

describe('colecciones: qué enseñan', () => {
  it('con palabras busca como Buscar, filtra por tipos y deja fuera lo terminado', async () => {
    const t = await items.createItem({ type: 'tarea', title: 'Actualizar el CV', area: 'personal' });
    await items.createItem({ type: 'tarea', title: 'Enviar el CV', area: 'personal', status: 'hecha' });
    const n = await items.createItem({ type: 'nota', title: 'Ideas', notes: 'Poner el CV en inglés' });
    await items.createItem({ type: 'idea', title: 'CV en vídeo' });
    const deps = { search: createMemorySearch(backend), items };
    const found = await collectionItems(deps, { query: 'cv', types: ['tarea', 'nota'], includeDone: false });
    expect(found.map((i) => i.id).sort()).toEqual([t.id, n.id].sort());
    expect(await collectionItems(deps, { query: 'cv', types: ['tarea'], includeDone: true })).toHaveLength(2);
  });

  it('sin palabras enseña todo lo de sus tipos; sin palabras ni tipos, nada', async () => {
    await items.createItem({ type: 'libro', title: 'Dune' });
    await items.createItem({ type: 'libro', title: 'Sapiens', status: 'leido' });
    await items.createItem({ type: 'idea', title: 'Algo' });
    const deps = { search: createMemorySearch(backend), items };
    expect((await collectionItems(deps, { query: '', types: ['libro'], includeDone: false })).map((i) => i.title)).toEqual(['Dune']);
    expect(await collectionItems(deps, { query: '', types: [], includeDone: false })).toEqual([]);
  });

  it('agrupa por tipo en el orden del registro y se describe en una línea', async () => {
    const a = await items.createItem({ type: 'nota', title: 'N' });
    const b = await items.createItem({ type: 'tarea', title: 'T', area: 'personal' });
    expect(groupCollection([a, b]).sections.map((s) => s.header)).toEqual(['Tareas', 'Notas']);
    expect(describeCollection({ query: 'cv', types: ['tarea', 'nota'], includeDone: true })).toBe('Tareas y Notas · con «cv» · incluye lo terminado');
    expect(describeCollection({ query: '', types: [], includeDone: false })).toBe('Todo');
  });
});

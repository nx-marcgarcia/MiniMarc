import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryEmbeddingStore } from '@/lib/db/embeddings';
import { createItemsRepo, type ItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { embedText, isWorkItem, refreshEmbeddings } from '@/lib/semantic/index';
import { searchBySense } from '@/lib/semantic/search';
import { fakeEmbedder } from './fakeEmbedder';

let backend: ReturnType<typeof createMemoryBackend>;
let items: ItemsRepo;
let store: ReturnType<typeof createMemoryEmbeddingStore>;
let embedder: ReturnType<typeof fakeEmbedder>;
let work: Set<string>;

beforeEach(() => {
  backend = createMemoryBackend();
  items = createItemsRepo(backend);
  work = new Set();
  // Like match_items' join: papelera and Trabajo never match.
  store = createMemoryEmbeddingStore({
    exclude: async () => new Set(backend.tables.items.filter((r) => r.deleted_at || r.area === 'trabajo').map((r) => String(r.id))),
  });
  embedder = fakeEmbedder();
});

const refresh = (batch?: number) => refreshEmbeddings({ items, workProjectIds: async () => work, store, embedder, batch });

describe('índice por significado', () => {
  it('el texto indexado lleva tipo, título, notas, campos propios y tags, sin URLs', async () => {
    const libro = await items.createItem({ type: 'libro', title: 'Sapiens', author: 'Harari', tags: ['historia'], data: { readingNotes: 'La revolución cognitiva', cover: 'https://covers.org/1.jpg' } });
    const text = embedText(libro);
    expect(text).toContain('Libro: Sapiens');
    expect(text).toContain('Autor: Harari');
    expect(text).toContain('La revolución cognitiva');
    expect(text).toContain('Tags: historia');
    expect(text).not.toContain('covers.org');
  });

  it('indexa en una sola llamada, no repite lo que no cambió y rehace lo editado', async () => {
    const a = await items.createItem({ type: 'idea', title: 'Reforma del baño' });
    await items.createItem({ type: 'nota', title: 'Películas pendientes' });
    expect(await refresh()).toEqual({ embedded: 2, removed: 0, pending: 0 });
    expect(embedder.calls).toHaveLength(1);
    expect(embedder.calls[0].purpose).toBe('document');
    expect(await refresh()).toEqual({ embedded: 0, removed: 0, pending: 0 });
    expect(embedder.calls).toHaveLength(1);
    await items.updateItem(a.id, { notes: 'Llamar al fontanero' });
    expect((await refresh()).embedded).toBe(1);
  });

  it('nada de Trabajo: ni por área ni por proyecto, y se borra si pasa a Trabajo', async () => {
    await items.createItem({ type: 'tarea', title: 'Informe trimestral', area: 'trabajo' });
    const enProyecto = await items.createItem({ type: 'nota', title: 'Acta', projectId: 'p-work' });
    const personal = await items.createItem({ type: 'nota', title: 'Lista de la compra' });
    work.add('p-work');
    await refresh();
    expect([...store.rows.keys()]).toEqual([personal.id]);
    expect(embedder.calls.flatMap((c) => c.texts).join(' ')).not.toMatch(/Informe|Acta/);
    expect(isWorkItem(enProyecto, work)).toBe(true);
    await items.updateItem(personal.id, { area: 'trabajo' });
    expect((await refresh()).removed).toBe(1);
    expect(store.rows.size).toBe(0);
  });

  it('por lotes: lo que no cabe queda pendiente para la siguiente pasada', async () => {
    for (let n = 0; n < 5; n++) await items.createItem({ type: 'nota', title: `Nota ${n}` });
    expect(await refresh(3)).toEqual({ embedded: 3, removed: 0, pending: 2 });
    expect(await refresh(3)).toEqual({ embedded: 2, removed: 0, pending: 0 });
  });

  it('sin la migración 0017 no llama a la IA', async () => {
    await items.createItem({ type: 'nota', title: 'Algo' });
    const off = { ...store, available: async () => false };
    expect(await refreshEmbeddings({ items, workProjectIds: async () => work, store: off, embedder })).toEqual({ embedded: 0, removed: 0, pending: 0 });
    expect(await searchBySense({ embedder, store: off, backend }, 'reforma')).toEqual([]);
    expect(embedder.calls).toHaveLength(0);
  });
});

describe('búsqueda por significado', () => {
  it('encuentra lo parecido aunque no comparta palabras, sin lo ya mostrado ni la papelera', async () => {
    const bano = await items.createItem({ type: 'idea', title: 'Reforma del baño' });
    const azulejos = await items.createItem({ type: 'compra', title: 'Azulejos blancos' });
    const borrada = await items.createItem({ type: 'nota', title: 'Presupuesto de la obra' });
    await items.createItem({ type: 'nota', title: 'Películas pendientes' });
    await refresh();
    await items.softDeleteItem(borrada.id);
    const found = await searchBySense({ embedder, store, backend }, 'obra en casa', { exclude: [bano.id], min: 0.5 });
    expect(found.map((i) => i.id)).toEqual([azulejos.id]);
    expect(embedder.calls.at(-1)?.purpose).toBe('query');
  });

  it('una consulta corta no gasta una llamada', async () => {
    expect(await searchBySense({ embedder, store, backend }, 'ab')).toEqual([]);
    expect(embedder.calls).toHaveLength(0);
  });
});

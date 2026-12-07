import { beforeEach, describe, expect, it } from 'vitest';
import { loadRelations, MENTIONS_MAX, NO_RELATIONS, relate, unrelate, type RelationsDeps } from '@/lib/actions/relations';
import { createItemsRepo, type ItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { createRelationsRepo } from '@/lib/db/relations';
import { createMemorySearch } from '@/lib/search/memory';

let items: ItemsRepo;
let deps: RelationsDeps;

beforeEach(() => {
  const backend = createMemoryBackend();
  items = createItemsRepo(backend);
  deps = { relations: createRelationsRepo(backend), search: createMemorySearch(backend) };
});

describe('relaciones: acciones', () => {
  it('lista lo relacionado (abiertos primero, luego por título) en los dos sentidos', async () => {
    const idea = await items.createItem({ type: 'idea', title: 'Blog personal' });
    const done = await items.createItem({ type: 'tarea', title: 'Abrir dominio', status: 'hecha' });
    const link = await items.createItem({ type: 'enlace', title: 'Cómo escribir' });
    const nota = await items.createItem({ type: 'nota', title: 'Temas' });
    await relate(deps, idea.id, done.id);
    await relate(deps, link.id, idea.id);
    await relate(deps, idea.id, nota.id);
    const view = await loadRelations(deps, idea.id, idea.title);
    expect(view.available).toBe(true);
    expect(view.related.map((i) => i.title)).toEqual(['Cómo escribir', 'Temas', 'Abrir dominio']);
    expect((await loadRelations(deps, link.id, link.title)).related.map((i) => i.title)).toEqual(['Blog personal']);
  });

  it('«Dónde se menciona»: los que nombran el título, sin el propio, sin los ya relacionados y sin la papelera', async () => {
    const idea = await items.createItem({ type: 'idea', title: 'Huerto' });
    const tarea = await items.createItem({ type: 'tarea', title: 'Comprar tierra', notes: 'para el huerto de la terraza' });
    const compra = await items.createItem({ type: 'compra', title: 'Semillas huerto' });
    const borrada = await items.createItem({ type: 'nota', title: 'Ideas huerto' });
    await items.softDeleteItem(borrada.id);
    await relate(deps, idea.id, compra.id);
    const view = await loadRelations(deps, idea.id, idea.title);
    expect(view.mentions.map((i) => i.id)).toEqual([tarea.id]);
  });

  it('no busca menciones con un título muy corto, y como mucho enseña cinco', async () => {
    const short = await items.createItem({ type: 'nota', title: 'CV' });
    await items.createItem({ type: 'tarea', title: 'Actualizar el CV' });
    expect((await loadRelations(deps, short.id, short.title)).mentions).toEqual([]);
    const libro = await items.createItem({ type: 'idea', title: 'Japón' });
    for (let n = 0; n < 7; n++) await items.createItem({ type: 'nota', title: `Japón ${n}` });
    expect((await loadRelations(deps, libro.id, libro.title)).mentions).toHaveLength(MENTIONS_MAX);
  });

  it('quitar deshace la relación; relacionarse consigo mismo es un error', async () => {
    const a = await items.createItem({ type: 'nota', title: 'Uno' });
    const b = await items.createItem({ type: 'nota', title: 'Dos' });
    await relate(deps, a.id, b.id);
    await unrelate(deps, b.id, a.id);
    expect((await loadRelations(deps, a.id, a.title)).related).toEqual([]);
    await expect(relate(deps, a.id, a.id)).rejects.toThrow(/consigo mismo/);
  });

  it('sin la migración 0015: no disponible, sin bloques, y relacionar lo explica', async () => {
    const unavailable: RelationsDeps = { ...deps, relations: { ...deps.relations, available: async () => false } };
    const a = await items.createItem({ type: 'nota', title: 'Huerto' });
    const b = await items.createItem({ type: 'nota', title: 'Huerto 2' });
    expect(await loadRelations(unavailable, a.id, a.title)).toEqual({ available: false, related: [], mentions: [] });
    await expect(relate(unavailable, a.id, b.id)).rejects.toThrow(NO_RELATIONS);
  });
});

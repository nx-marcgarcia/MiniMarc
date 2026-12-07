import { beforeEach, describe, expect, it } from 'vitest';
import { createItemsRepo, type ItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { createRelationsRepo, relationPair, type RelationsRepo } from '@/lib/db/relations';

let items: ItemsRepo;
let relations: RelationsRepo;
let backend: ReturnType<typeof createMemoryBackend>;

beforeEach(() => {
  backend = createMemoryBackend();
  items = createItemsRepo(backend);
  relations = createRelationsRepo(backend);
});

describe('relaciones entre elementos', () => {
  it('relacionar es simétrico e idempotente', async () => {
    const a = await items.createItem({ type: 'enlace', title: 'Artículo sobre blogs' });
    const b = await items.createItem({ type: 'idea', title: 'Blog personal' });
    await relations.relate(a.id, b.id);
    await relations.relate(b.id, a.id);
    expect(backend.tables.item_relations).toHaveLength(1);
    expect(await relations.relatedIds(a.id)).toEqual([b.id]);
    expect(await relations.relatedIds(b.id)).toEqual([a.id]);
  });

  it('guarda el par ordenado y no deja relacionar un elemento consigo mismo', () => {
    expect(relationPair('b', 'a')).toEqual({ a_id: 'a', b_id: 'b' });
    expect(() => relationPair('a', 'a')).toThrow();
  });

  it('quitar deshace la relación en los dos sentidos', async () => {
    const a = await items.createItem({ type: 'nota', title: 'Uno' });
    const b = await items.createItem({ type: 'nota', title: 'Dos' });
    await relations.relate(a.id, b.id);
    await relations.unrelate(b.id, a.id);
    expect(await relations.relatedIds(a.id)).toEqual([]);
  });

  it('los elementos relacionados no incluyen los de la papelera', async () => {
    const a = await items.createItem({ type: 'idea', title: 'Huerto' });
    const b = await items.createItem({ type: 'compra', title: 'Semillas' });
    const c = await items.createItem({ type: 'tarea', title: 'Preparar la tierra' });
    await relations.relate(a.id, b.id);
    await relations.relate(a.id, c.id);
    await items.softDeleteItem(c.id);
    expect((await relations.relatedItems(a.id)).map((i) => i.title)).toEqual(['Semillas']);
  });

  it('sin la migración 0015 lee vacío y no está disponible', async () => {
    const missing = {
      ...backend,
      select: async (t: string, w?: never) => {
        if (t === 'item_relations') throw new Error('Could not find the table public.item_relations in the schema cache');
        return backend.select(t as never, w);
      },
    };
    const repo = createRelationsRepo(missing);
    expect(await repo.relatedIds('x')).toEqual([]);
    expect(await repo.listAll()).toEqual([]);
    expect(await repo.available()).toBe(false);
    expect(await relations.available()).toBe(true);
  });
});

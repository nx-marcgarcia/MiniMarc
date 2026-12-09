/** Write actions of the colecciones guardadas, over an injected repo (app/actions/collections.ts exposes them). */
import type { Collection, CollectionInput, CollectionsRepo } from '@/lib/db/collections';
import { ITEM_TYPE_IDS } from '@/lib/items/itemTypes';
import { UserError } from './result';

export const NO_COLLECTIONS = 'Falta aplicar la migración 0018 en Supabase (SQL Editor).';

const text = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === 'string' ? v.trim() : '';
};

/** The sheet's fields: name, words, the ticked types and the two switches. */
export function collectionFromForm(fd: FormData): CollectionInput {
  const name = text(fd, 'name');
  if (!name) throw new UserError('Ponle un nombre.');
  const types = fd.getAll('types').map(String).filter((t) => (ITEM_TYPE_IDS as string[]).includes(t));
  const query = text(fd, 'query');
  if (!query && types.length === 0) throw new UserError('Elige al menos un tipo o escribe qué buscar.');
  return { name, query, types, includeDone: fd.get('includeDone') === 'on', pinned: fd.get('pinned') === 'on' };
}

async function ready(repo: CollectionsRepo) {
  if (!(await repo.available())) throw new UserError(NO_COLLECTIONS);
}

const duplicate = (e: unknown) => /duplicate key|unique/i.test(e instanceof Error ? e.message : '');

export async function createCollection(repo: CollectionsRepo, fd: FormData): Promise<Collection> {
  await ready(repo);
  try {
    return await repo.create(collectionFromForm(fd));
  } catch (e) {
    if (duplicate(e)) throw new UserError('Ya tienes una colección con ese nombre.');
    throw e;
  }
}

export async function updateCollection(repo: CollectionsRepo, id: string, fd: FormData): Promise<Collection> {
  try {
    return await repo.update(id, collectionFromForm(fd));
  } catch (e) {
    if (duplicate(e)) throw new UserError('Ya tienes una colección con ese nombre.');
    throw e;
  }
}

export const setPinned = (repo: CollectionsRepo, id: string, pinned: boolean) => repo.update(id, { pinned: Boolean(pinned) });
export const deleteCollection = (repo: CollectionsRepo, id: string) => repo.remove(id);

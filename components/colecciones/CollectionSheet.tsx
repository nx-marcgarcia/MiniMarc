'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition, type FormEvent } from 'react';
import { createCollection, updateCollection } from '@/app/actions/collections';
import { InsetList, Sheet } from '@/components/ui';
import { settle } from '@/lib/actions/result';
import type { Collection } from '@/lib/db/collections';
import { ITEM_TYPE_IDS, ITEM_TYPES } from '@/lib/items/itemTypes';

const FORM_ID = 'collection-sheet-form';
const OFFLINE = 'No se ha podido guardar. Revisa la conexión e inténtalo de nuevo.';

export type CollectionDraft = Partial<Pick<Collection, 'name' | 'query' | 'types' | 'includeDone' | 'pinned'>>;

/**
 * New collection (then opens it) or edit one: name, words, types and whether it counts what is
 * finished, and whether it is a favourite (top of the Biblioteca).
 */
export function CollectionSheet({ open, onClose, collection, draft }: { open: boolean; onClose: () => void; collection?: Collection; draft?: CollectionDraft }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const start: CollectionDraft = collection ?? draft ?? {};

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;
    const fd = new FormData(e.currentTarget);
    if (!String(fd.get('name') ?? '').trim()) return setError('Ponle un nombre.');
    setError(null);
    inFlight.current = true;
    startTransition(async () => {
      const result = await settle(() => (collection ? updateCollection(collection.id, fd) : createCollection(fd)), OFFLINE);
      inFlight.current = false;
      if (!result.ok) return setError(result.error);
      onClose();
      if (collection) router.refresh();
      else router.push(`/colecciones/${result.value.id}`);
    });
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={collection ? 'Editar colección' : 'Nueva colección'}
      leading={
        <button type="button" className="ui-bar-button" onClick={onClose}>
          Cancelar
        </button>
      }
      trailing={
        <button type="submit" form={FORM_ID} className="ui-bar-button ui-bar-button--strong" disabled={pending}>
          {collection ? 'OK' : 'Crear'}
        </button>
      }
    >
      <form key={`${collection?.id ?? 'new'}-${String(open)}`} id={FORM_ID} onSubmit={handleSubmit} className="app-form">
        <InsetList>
          <input className="app-input app-input--title" name="name" defaultValue={start.name} placeholder="Todo lo del CV, Lecturas cortas…" aria-label="Nombre" autoComplete="off" maxLength={80} />
        </InsetList>
        <InsetList footer="Con palabras, busca como Buscar (también en notas, subtareas y campos). Sin palabras, enseña todo lo de los tipos que marques.">
          <label className="app-field">
            <span>Buscar</span>
            <input className="app-input" name="query" defaultValue={start.query} placeholder="Opcional" autoComplete="off" maxLength={100} />
          </label>
        </InsetList>
        <InsetList header="Tipos" footer="Sin marcar ninguno, entran todos.">
          {ITEM_TYPE_IDS.map((t) => (
            <label key={t} className="app-field app-check">
              <span>{ITEM_TYPES[t].plural}</span>
              <input type="checkbox" name="types" value={t} defaultChecked={start.types?.includes(t)} />
            </label>
          ))}
        </InsetList>
        <InsetList>
          <label className="app-field app-check">
            <span>Incluir lo terminado</span>
            <input type="checkbox" name="includeDone" defaultChecked={start.includeDone} />
          </label>
          <label className="app-field app-check">
            <span>Favorita (arriba en la Biblioteca)</span>
            <input type="checkbox" name="pinned" defaultChecked={start.pinned} />
          </label>
        </InsetList>
        {error && (
          <p className="app-form__error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Sheet>
  );
}

'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { deleteCollection, setCollectionPinned } from '@/app/actions/collections';
import { settle, type ActionResult } from '@/lib/actions/result';
import { describeCollection } from '@/lib/collections';
import type { Collection } from '@/lib/db/collections';
import { CollectionSheet } from './CollectionSheet';

/** A collection's page, above its items: what it is, and Editar · Favorita · Eliminar. */
export function CollectionActions({ collection }: { collection: Collection }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const act = (call: () => Promise<ActionResult<unknown>>, then: () => void) =>
    startTransition(async () => {
      const r = await settle(call, 'No se ha podido guardar. Revisa la conexión e inténtalo de nuevo.');
      if (!r.ok) return setError(r.error);
      then();
    });

  return (
    <div className="app-collection">
      <p className="app-collection__what">{describeCollection(collection)}</p>
      <div className="app-actions">
        <button type="button" className="app-btn app-btn--tint" onClick={() => setEditing(true)}>
          Editar
        </button>
        <button type="button" className="app-btn app-btn--ghost" disabled={pending} onClick={() => act(() => setCollectionPinned(collection.id, !collection.pinned), () => router.refresh())}>
          {collection.pinned ? 'Quitar de favoritas' : 'Favorita'}
        </button>
        {confirming ? (
          <button type="button" className="app-btn app-btn--danger" disabled={pending} onClick={() => act(() => deleteCollection(collection.id), () => router.push('/colecciones'))}>
            Sí, eliminarla
          </button>
        ) : (
          <button type="button" className="app-btn app-btn--danger" onClick={() => setConfirming(true)}>
            Eliminar
          </button>
        )}
      </div>
      {error && (
        <p className="app-form__error" role="alert">
          {error}
        </p>
      )}
      <CollectionSheet open={editing} onClose={() => setEditing(false)} collection={collection} />
    </div>
  );
}

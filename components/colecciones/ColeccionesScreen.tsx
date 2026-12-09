'use client';

import { useState } from 'react';
import { AddButton } from '@/components/app/AddButton';
import { InsetList, LargeTitle, Row } from '@/components/ui';
import { describeCollection } from '@/lib/collections';
import type { Collection } from '@/lib/db/collections';
import { CollectionSheet } from './CollectionSheet';

/** /colecciones: every saved collection, favourites first. */
export function ColeccionesScreen({ available, collections }: { available: boolean; collections: Collection[] }) {
  const [open, setOpen] = useState(false);
  return (
    <LargeTitle title="Colecciones" trailing={available ? <AddButton what="Nueva colección" onClick={() => setOpen(true)} /> : undefined}>
      {!available ? (
        <p className="app-empty">Falta aplicar la migración 0018 en Supabase (SQL Editor) para guardar colecciones.</p>
      ) : collections.length === 0 ? (
        <p className="app-empty">Guarda búsquedas que repites: «Todo lo del CV», «Compras para casa», «Lecturas cortas». También desde Buscar, con «Guardar como colección».</p>
      ) : (
        <InsetList>
          {collections.map((c) => (
            <Row key={c.id} href={`/colecciones/${c.id}`} title={c.pinned ? `★ ${c.name}` : c.name} subtitle={describeCollection(c)} />
          ))}
        </InsetList>
      )}
      <CollectionSheet open={open} onClose={() => setOpen(false)} />
    </LargeTitle>
  );
}

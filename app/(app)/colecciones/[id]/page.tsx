import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { CollectionActions } from '@/components/colecciones/CollectionActions';
import { ItemsScreen } from '@/components/items/ItemsScreen';
import { ScreenFallback } from '@/components/items/ScreenFallback';
import { readColeccion } from '@/lib/cache/reads';

export const metadata: Metadata = { title: 'Colección' };

type Params = Promise<{ id: string }>;

export default function ColeccionPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<ScreenFallback title="" rows={6} />}>
      <Coleccion params={params} />
    </Suspense>
  );
}

/** A saved collection, worked out now: its items by type, editable like any list. */
async function Coleccion({ params }: { params: Params }) {
  const { id } = await params;
  const data = await readColeccion(id);
  if (!data) notFound();
  const { collection, view, people, photos, today } = data;
  return (
    <ItemsScreen
      title={collection.name}
      today={today}
      sections={view.sections.length > 0 ? view.sections : [{ key: 'vacia', items: [] }]}
      people={people}
      photos={photos}
      showArea
      before={<CollectionActions collection={collection} />}
      emptyText="Ahora mismo no hay nada en esta colección."
    />
  );
}

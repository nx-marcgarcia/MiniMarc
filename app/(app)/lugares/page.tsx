import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ItemsScreen } from '@/components/items/ItemsScreen';
import { ScreenFallback } from '@/components/items/ScreenFallback';
import { readTypeAll } from '@/lib/cache/reads';
import { newestFirst, sectionsByState } from '@/lib/tiposNuevos';

export const metadata: Metadata = { title: 'Lugares' };

export default function LugaresPage() {
  return (
    <Suspense fallback={<ScreenFallback title="Lugares" />}>
      <Lugares />
    </Suspense>
  );
}

/** Restaurantes, bares y sitios por ir, y los ya visitados con su valoración. */
async function Lugares() {
  const { items, photos, today } = await readTypeAll('lugar');
  const sections = sectionsByState('lugar', items, newestFirst);
  return (
    <ItemsScreen
      title="Lugares"
      today={today}
      sections={sections.length > 0 ? sections : [{ key: 'por_ir', items: [] }]}
      photos={photos}
      emptyText="Guarda sitios por ir sin convertirlos en tareas: restaurantes, bares, escapadas. Con quién te lo recomendó y el enlace de Maps."
      newItem={{ type: 'lugar', label: 'Nuevo lugar' }}
    />
  );
}

import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ItemsScreen } from '@/components/items/ItemsScreen';
import { ScreenFallback } from '@/components/items/ScreenFallback';
import { readTypeAll } from '@/lib/cache/reads';
import { newestFirst, sectionsByState } from '@/lib/tiposNuevos';

export const metadata: Metadata = { title: 'Decisiones' };

export default function DecisionesPage() {
  return (
    <Suspense fallback={<ScreenFallback title="Decisiones" />}>
      <Decisiones />
    </Suspense>
  );
}

/** What you decided, the alternatives and why, so the same debate does not start again. */
async function Decisiones() {
  const { items, photos, today } = await readTypeAll('decision');
  const sections = sectionsByState('decision', items, newestFirst);
  return (
    <ItemsScreen
      title="Decisiones"
      today={today}
      sections={sections.length > 0 ? sections : [{ key: 'por_decidir', items: [] }]}
      photos={photos}
      emptyText="Apunta lo que decides, las alternativas y el motivo. Con «Revisar el», te avisa para volver a pensarla."
      newItem={{ type: 'decision', label: 'Nueva decisión' }}
    />
  );
}

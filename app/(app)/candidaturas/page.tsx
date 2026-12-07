import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ItemsScreen } from '@/components/items/ItemsScreen';
import { ScreenFallback } from '@/components/items/ScreenFallback';
import { readByType } from '@/lib/cache/reads';
import { groupCandidaturas } from '@/lib/candidaturas';

export const metadata: Metadata = { title: 'Candidaturas' };

export default function CandidaturasPage() {
  return (
    <Suspense fallback={<ScreenFallback title="Candidaturas" />}>
      <Candidaturas />
    </Suspense>
  );
}

/** Job applications by state (Por enviar → Oferta); the ones due a follow-up first. Closed ones go to the Archivo. */
async function Candidaturas() {
  const { items, photos, today } = await readByType('candidatura');
  const sections = groupCandidaturas(items, today);
  return (
    <ItemsScreen
      title="Candidaturas"
      today={today}
      sections={sections.length > 0 ? sections : [{ key: 'por_enviar', items: [] }]}
      photos={photos}
      emptyText="No hay candidaturas. Añade una con la empresa y el puesto; te recordará hacer seguimiento."
      newItem={{ type: 'candidatura', label: 'Nueva candidatura' }}
    />
  );
}

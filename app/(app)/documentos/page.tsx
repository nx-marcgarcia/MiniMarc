import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ItemsScreen } from '@/components/items/ItemsScreen';
import { ScreenFallback } from '@/components/items/ScreenFallback';
import { readTypeAll } from '@/lib/cache/reads';
import { byExpiry, sectionsByState } from '@/lib/tiposNuevos';

export const metadata: Metadata = { title: 'Documentos' };

export default function DocumentosPage() {
  return (
    <Suspense fallback={<ScreenFallback title="Documentos" />}>
      <Documentos />
    </Suspense>
  );
}

/** Facturas, garantías, contratos, seguros y documentos: lo que vence antes, primero. */
async function Documentos() {
  const { items, photos, today } = await readTypeAll('documento');
  const sections = sectionsByState('documento', items, byExpiry);
  return (
    <ItemsScreen
      title="Documentos"
      today={today}
      sections={sections.length > 0 ? sections : [{ key: 'vigente', items: [] }]}
      photos={photos}
      emptyText="Guarda facturas, garantías, seguros y contratos con su foto y su fecha de vencimiento: te avisa un mes antes."
      newItem={{ type: 'documento', label: 'Nuevo documento' }}
    />
  );
}

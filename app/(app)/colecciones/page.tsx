import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ColeccionesScreen } from '@/components/colecciones/ColeccionesScreen';
import { ScreenFallback } from '@/components/items/ScreenFallback';
import { readColecciones } from '@/lib/cache/reads';

export const metadata: Metadata = { title: 'Colecciones' };

export default function ColeccionesPage() {
  return (
    <Suspense fallback={<ScreenFallback title="Colecciones" />}>
      <Colecciones />
    </Suspense>
  );
}

async function Colecciones() {
  return <ColeccionesScreen {...await readColecciones()} />;
}

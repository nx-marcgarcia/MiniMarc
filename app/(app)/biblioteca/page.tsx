import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ArchiveIcon, AutoIcon, BagIcon, BriefcaseIcon, DocIcon, FolderIcon, PinIcon, ScaleIcon, BookIcon, GiftIcon, GlobeIcon, IdeaIcon, PlayIcon, NoteIcon, SettingsIcon, WeekIcon } from '@/components/icons';
import { InsetList, LargeTitle, Row } from '@/components/ui';
import { readColecciones, readListCounts } from '@/lib/cache/reads';
import { describeCollection } from '@/lib/collections';
import type { Collection } from '@/lib/db/collections';

export const metadata: Metadata = { title: 'Biblioteca' };

type Counts = Awaited<ReturnType<typeof readListCounts>>;

export default function BibliotecaPage() {
  return (
    <LargeTitle title="Biblioteca">
      <Suspense fallback={<Hub counts={null} favorites={[]} />}>
        <HubWithCounts />
      </Suspense>
    </LargeTitle>
  );
}

async function HubWithCounts() {
  const [counts, { collections }] = await Promise.all([readListCounts(), readColecciones()]);
  return <Hub counts={counts} favorites={collections.filter((c) => c.pinned)} />;
}

const tile = (icon: React.ReactNode) => <span className="ui-icon-tile">{icon}</span>;
const count = (n: number | undefined) => (n ? String(n) : undefined);

/**
 * Biblioteca: every collection, grouped by what you do with it (same groups as the sidebar), plus
 * Archivo, Revisión semanal and Ajustes. Hoy, Bandeja, Tareas and Proyectos are tabs of their own.
 */
function Hub({ counts, favorites }: { counts: Counts | null; favorites: Collection[] }) {
  return (
    <>
      {favorites.length > 0 && (
        <InsetList header="Favoritas">
          {favorites.map((c) => (
            <Row key={c.id} href={`/colecciones/${c.id}`} leading={tile(<FolderIcon />)} title={c.name} subtitle={describeCollection(c)} />
          ))}
        </InsetList>
      )}
      <InsetList header="Por conseguir">
        <Row href="/compras" leading={tile(<BagIcon />)} title="Compras" subtitle="Lo que quieres comprar, por tienda" detail={count(counts?.compras)} />
        <Row
          href="/personas"
          leading={tile(<GiftIcon />)}
          title="Personas y regalos"
          subtitle="Cumpleaños, fechas e ideas de regalo"
          detail={count(counts?.regalos)}
        />
        <Row href="/candidaturas" leading={tile(<BriefcaseIcon />)} title="Candidaturas" subtitle="Empresas, entrevistas y seguimiento" detail={count(counts?.candidaturas)} />
      </InsetList>
      <InsetList header="Para leer y ver">
        <Row href="/libros" leading={tile(<BookIcon />)} title="Libros" subtitle="Por leer y leyendo" detail={count(counts?.libros)} />
        <Row href="/enlaces" leading={tile(<GlobeIcon />)} title="Enlaces" subtitle="Artículos y vídeos para más tarde" detail={count(counts?.enlaces)} />
        <Row href="/videos" leading={tile(<PlayIcon />)} title="Vídeos" subtitle="Reels y Shorts: recetas y trucos, resumidos" detail={count(counts?.videos)} />
      </InsetList>
      <InsetList header="Para pensar">
        <Row href="/ideas" leading={tile(<IdeaIcon />)} title="Ideas" subtitle="De semilla a en marcha" detail={count(counts?.ideas)} />
        <Row href="/notas" leading={tile(<NoteIcon />)} title="Notas" subtitle="Datos y apuntes que quieres guardar" detail={count(counts?.notas)} />
        <Row href="/decisiones" leading={tile(<ScaleIcon />)} title="Decisiones" subtitle="Qué decidiste y por qué" detail={count(counts?.decisiones)} />
      </InsetList>
      <InsetList header="Para guardar">
        <Row href="/documentos" leading={tile(<DocIcon />)} title="Documentos" subtitle="Facturas, garantías, seguros y vencimientos" detail={count(counts?.documentos)} />
        <Row href="/lugares" leading={tile(<PinIcon />)} title="Lugares" subtitle="Restaurantes y sitios por ir" detail={count(counts?.lugares)} />
      </InsetList>
      <InsetList>
        <Row href="/preguntar" leading={tile(<AutoIcon />)} title="Pregúntale a mi cerebro" subtitle="Respuestas con lo que tienes guardado" />
        <Row href="/colecciones" leading={tile(<FolderIcon />)} title="Colecciones" subtitle="Tus búsquedas guardadas" />
      </InsetList>
      <InsetList>
        <Row href="/archivo" leading={tile(<ArchiveIcon />)} title="Archivo" subtitle="Lo terminado y archivado, por meses" />
        <Row href="/revision" leading={tile(<WeekIcon />)} title="Revisión semanal" subtitle="Bandeja a cero, proyectos y lo olvidado" />
        <Row href="/ajustes" leading={tile(<SettingsIcon />)} title="Ajustes" subtitle="Avisos, Telegram, iPhone y copia de seguridad" />
      </InsetList>
    </>
  );
}

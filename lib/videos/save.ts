/**
 * Guardar un vídeo: el elemento se crea al momento, pendiente de procesar (lo procesa después
 * withServerVideos). Si ya hay un vídeo (no borrado) con el mismo enlace, se devuelve ese y no se
 * crea otro, así un reel compartido dos veces no gasta IA dos veces. Nunca es Trabajo.
 */
import type { ItemsRepo } from '@/lib/db/items';
import type { Item, Origin } from '@/lib/db/types';
import type { VideoUrl } from './url';

const TITLES = { instagram: 'Reel de Instagram', youtube: 'Short de YouTube' } as const;

export async function saveVideo(
  items: Pick<ItemsRepo, 'createItem' | 'listItems'>,
  video: VideoUrl,
  opts: { origin: Origin; sourceText?: string },
): Promise<{ item: Item; existing: boolean }> {
  const found = (await items.listItems({ type: 'video' })).find((i) => !i.deletedAt && i.link === video.url);
  if (found) return { item: found, existing: true };
  const item = await items.createItem({
    type: 'video',
    title: TITLES[video.source],
    link: video.url,
    area: null,
    origin: opts.origin,
    ...(opts.sourceText && { sourceText: opts.sourceText }),
    data: { source: video.source },
  });
  return { item, existing: false };
}

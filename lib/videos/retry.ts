/**
 * Reintentos de vídeos. El cron (cada 30 min) vuelve a procesar los pendientes atascados (una
 * función que se cortó, un workflow que nunca respondió) y los que fallaron con menos de 3
 * intentos, siempre pasados 15 minutos desde el último cambio. «Reintentar» en la ficha lo pide
 * Marc: vale siempre, aunque se hayan agotado los intentos.
 */
import { UserError } from '@/lib/actions/result';
import type { ItemsRepo } from '@/lib/db/items';
import type { Item } from '@/lib/db/types';
import { processVideo, type ProcessDeps } from './process';

export const VIDEO_STUCK_MS = 15 * 60_000;
export const VIDEO_MAX_ATTEMPTS = 3;
export const VIDEO_RETRY_CAP = 3;

export function videosToRetry(items: Item[], now: Date): Item[] {
  const before = now.getTime() - VIDEO_STUCK_MS;
  return items
    .filter((i) => i.type === 'video' && !i.deletedAt && !i.archived && i.area !== 'trabajo' && Date.parse(i.updatedAt) <= before)
    .filter((i) => i.data.processing === 'pendiente' || (i.data.processing === 'error' && Number(i.data.attempts ?? 0) < VIDEO_MAX_ATTEMPTS))
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
    .slice(0, VIDEO_RETRY_CAP);
}

/** One by one (each is a call to the AI or to GitHub). Returns how many were tried. */
export async function retryVideos(deps: ProcessDeps): Promise<number> {
  const todo = videosToRetry(await deps.items.listItems({ type: 'video' }), deps.now());
  for (const item of todo) await processVideo(deps, item.id);
  return todo.length;
}

/** «Reintentar»: back to pending without the error. Saved through withServerVideos, that processes it. */
export async function requeueVideo(items: Pick<ItemsRepo, 'listItems' | 'updateItem'>, id: string): Promise<Item> {
  const item = (await items.listItems({ type: 'video' })).find((i) => i.id === id && !i.deletedAt);
  if (!item) throw new UserError('Este vídeo ya no existe');
  const data: Record<string, unknown> = { ...item.data, processing: 'pendiente' };
  delete data.processingError;
  return items.updateItem(id, { data });
}

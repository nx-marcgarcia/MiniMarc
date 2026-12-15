/**
 * El procesado de un vídeo guardado (pura: todo lo de fuera entra por ProcessDeps).
 *   - YouTube: en el propio servidor. Autor y título del oEmbed, la portada de i.ytimg.com y el
 *     análisis con la URL del vídeo.
 *   - Instagram: se pide al workflow de GitHub Actions (yt-dlp necesita un binario y una sesión);
 *     el vídeo vuelve por /api/videos/ingest y termina en finishVideo.
 * Nunca un vídeo de Trabajo. Un fallo deja el vídeo en `error`, con su enlace, para reintentar.
 */
import { isQuotaError } from '@/lib/ai/gemini';
import type { AiProvider } from '@/lib/ai/provider';
import type { ItemsRepo } from '@/lib/db/items';
import type { Item } from '@/lib/db/types';
import { analyzeVideo, type VideoAnalysis } from './analyze';
import { videoFromLink } from './url';

export type VideoNotice = { kind: 'done' | 'failed' | 'not_video' | 'cookies'; item: Pick<Item, 'id' | 'title' | 'data'> };

export type ImageBlob = { body: Blob; contentType: string };

export interface ProcessDeps {
  /** Sin envolver con withServerVideos (si no, guardar el resultado volvería a lanzar el procesado). */
  items: Pick<ItemsRepo, 'listItems' | 'updateItem'>;
  ai: AiProvider;
  /** Las categorías fijas más las de Marc. */
  categories: () => Promise<string[]>;
  tags: { list: () => Promise<string[]>; upsert: (names: string[]) => Promise<string[]> };
  youtubeInfo: (url: string) => Promise<{ title: string | null; author: string | null; thumbnail: string | null }>;
  fetchImage: (url: string) => Promise<ImageBlob | null>;
  /** Guarda la portada como primera foto del item; no hace nada si ya tiene una. */
  saveCover: (itemId: string, image: ImageBlob) => Promise<void>;
  /** Pide el workflow de Instagram. Lanza si no se puede (sin token, GitHub caído). */
  dispatch: (item: Item) => Promise<void>;
  /** Telegram. Nunca debería lanzar; si lo hace, se ignora. */
  notify: (n: VideoNotice) => Promise<void>;
  now: () => Date;
}

export type ProcessOutcome = 'listo' | 'enviado' | 'error' | 'omitido';

/** Los títulos con que se guarda un vídeo antes de analizarlo: el análisis los cambia; uno puesto a mano, no. */
const PLACEHOLDER_TITLES = new Set(['Reel de Instagram', 'Short de YouTube']);

export const NOT_A_VIDEO_LINK = 'Este enlace no es de Instagram ni de YouTube';
/** Instagram closed the secondary account's session: nothing works until Marc renews the cookies. */
export const LOGIN_ERROR = 'Instagram pide renovar la sesión';
/** Tries the cron makes on its own (Reintentar has no limit). */
export const VIDEO_MAX_ATTEMPTS = 3;

/** Por qué falló, dicho para Marc (sin detalle técnico). */
export function failureText(err: unknown): string {
  if (isQuotaError(err)) return 'Gemini no acepta más peticiones por ahora';
  const msg = err instanceof Error ? err.message : '';
  if (/Tope diario/.test(msg)) return 'Se ha llegado al tope diario de la IA';
  if (/Tiempo de espera/.test(msg)) return 'La IA ha tardado demasiado';
  if (/GITHUB_DISPATCH_TOKEN/.test(msg)) return 'Falta configurar GitHub para Instagram';
  if (/GitHub/i.test(msg)) return 'GitHub no ha aceptado el encargo';
  return 'No se ha podido procesar';
}

async function quietly(p: () => Promise<unknown>): Promise<void> {
  try {
    await p();
  } catch {
    // Un extra (aviso, portada) nunca tumba el procesado.
  }
}

async function findVideo(deps: Pick<ProcessDeps, 'items'>, itemId: string): Promise<Item | null> {
  return (await deps.items.listItems({ type: 'video' })).find((i) => i.id === itemId && !i.deletedAt) ?? null;
}

export async function processVideo(deps: ProcessDeps, itemId: string): Promise<ProcessOutcome> {
  const item = await findVideo(deps, itemId);
  if (!item || item.area === 'trabajo' || item.data.processing === 'listo') return 'omitido';
  const video = videoFromLink(item.link);
  if (!video) {
    // Nothing a retry could fix: the attempts are spent so the cron leaves it alone.
    await failVideo(deps, { ...item, data: { ...item.data, attempts: VIDEO_MAX_ATTEMPTS } }, NOT_A_VIDEO_LINK);
    return 'error';
  }
  const attempts = Number(item.data.attempts ?? 0) + 1;
  // A link moved by hand from Enlaces keeps its tracking parameters (or /p/): the clean one is
  // what GitHub gets and what a later share is compared with.
  const current = await deps.items.updateItem(item.id, {
    ...(video.url !== item.link && { link: video.url }),
    data: { ...withoutError(item.data), source: video.source, processing: 'pendiente', attempts },
  });
  try {
    if (video.source === 'instagram') {
      await deps.dispatch(current);
      return 'enviado';
    }
    const info = await deps.youtubeInfo(`https://www.youtube.com/watch?v=${video.id}`).catch(() => null);
    await quietly(async () => {
      const image = await deps.fetchImage(info?.thumbnail ?? `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`);
      if (image) await deps.saveCover(item.id, image);
    });
    const [categories, tags] = await Promise.all([deps.categories(), deps.tags.list().catch(() => [])]);
    const analysis = await analyzeVideo(deps.ai, { fileUri: `https://www.youtube.com/watch?v=${video.id}` }, { caption: info?.title ?? null, categories, tags });
    await finishVideo(deps, current, analysis, { author: info?.author, caption: info?.title });
    return 'listo';
  } catch (err) {
    // El código y el mensaje de la API (no llevan el prompt ni la respuesta): sin ellos no se sabe por qué falló.
    const e = (err ?? {}) as { status?: unknown; message?: unknown };
    const msg = typeof e.message === 'string' ? e.message.slice(0, 300) : '';
    console.error('video failed:', err instanceof Error ? err.name : 'unknown error', e.status ?? '', msg);
    await failVideo(deps, current, failureText(err));
    return 'error';
  }
}

function withoutError(data: Record<string, unknown>): Record<string, unknown> {
  const rest = { ...data };
  delete rest.processingError;
  return rest;
}

const clean = (v: string | null | undefined) => (v && v.trim() ? v.trim() : undefined);

/** Guarda el análisis: título (si no lo puso Marc), tags y campos; el vídeo queda listo y Telegram lo dice. */
export async function finishVideo(
  deps: Pick<ProcessDeps, 'items' | 'tags' | 'notify' | 'now'>,
  item: Item,
  analysis: VideoAnalysis,
  meta: { author?: string | null; caption?: string | null; durationSec?: number | null },
): Promise<Item> {
  const tags = await deps.tags.upsert(analysis.tags).catch(() => analysis.tags);
  const author = clean(meta.author);
  const caption = clean(meta.caption);
  const data: Record<string, unknown> = {
    ...withoutError(item.data),
    category: analysis.category,
    summary: analysis.summary,
    isRecipe: analysis.isRecipe,
    ingredients: analysis.ingredients,
    steps: analysis.steps,
    transcript: analysis.transcript,
    ...(author && { author }),
    ...(caption && { caption }),
    ...(meta.durationSec != null && meta.durationSec >= 0 && { durationSec: Math.round(meta.durationSec) }),
    processing: 'listo',
    processedAt: deps.now().toISOString(),
  };
  const saved = await deps.items.updateItem(item.id, {
    ...(PLACEHOLDER_TITLES.has(item.title) && { title: analysis.title }),
    tags: [...new Set([...item.tags, ...tags])],
    data,
  });
  await quietly(() => deps.notify({ kind: 'done', item: saved }));
  return saved;
}

/** El vídeo queda en `error` con el motivo (la ficha ofrece Reintentar) y Telegram lo dice. */
export async function failVideo(deps: Pick<ProcessDeps, 'items' | 'notify'>, item: Item, reason: string): Promise<Item> {
  const saved = await deps.items.updateItem(item.id, { data: { ...item.data, processing: 'error', processingError: reason } });
  await quietly(() => deps.notify({ kind: 'failed', item: saved }));
  return saved;
}

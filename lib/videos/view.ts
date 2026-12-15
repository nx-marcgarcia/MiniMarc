/** What the Vídeos screen and a video's ficha show: filters, search and the embed. Pure, client-safe. */
import type { Item } from '@/lib/db/types';
import { normalizeSearch } from '@/lib/search/normalize';
import { videoFromLink, type VideoSource } from './url';

export type VideoFilter = { category: string | null; source: VideoSource | null; tag: string | null; query: string };

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);

export const videoSource = (item: Item): VideoSource | null => {
  const s = item.data.source;
  return s === 'instagram' || s === 'youtube' ? s : (videoFromLink(item.link)?.source ?? null);
};

export const videoCategory = (item: Item): string | null => str(item.data.category) || null;

/** Everything a video is found by: title, summary, ingredients, steps, tags, the post's text and the transcript. */
function haystack(item: Item): string {
  const d = item.data;
  return normalizeSearch(
    [item.title, item.notes ?? '', str(d.summary), ...strs(d.ingredients), ...strs(d.steps), ...item.tags, str(d.caption), str(d.author), str(d.transcript)].join(' '),
  );
}

export function filterVideos(items: Item[], f: VideoFilter): Item[] {
  const words = normalizeSearch(f.query).split(/\s+/).filter(Boolean);
  return items
    .filter((i) => i.type === 'video' && !i.archived && !i.deletedAt)
    .filter((i) => !f.category || videoCategory(i) === f.category)
    .filter((i) => !f.source || videoSource(i) === f.source)
    .filter((i) => !f.tag || i.tags.includes(f.tag))
    .filter((i) => {
      if (words.length === 0) return true;
      const text = haystack(i);
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** The categories that have videos, in the list's order (the ones no longer in it at the end). */
export function categoriesIn(items: Item[], order: readonly string[]): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const i of items) {
    const c = videoCategory(i);
    if (c && !i.archived) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const known = order.filter((c) => counts.has(c));
  const rest = [...counts.keys()].filter((c) => !order.includes(c)).sort((a, b) => a.localeCompare(b, 'es'));
  return [...known, ...rest].map((value) => ({ value, count: counts.get(value)! }));
}

export function tagsIn(items: Item[]): string[] {
  return [...new Set(items.filter((i) => !i.archived).flatMap((i) => i.tags))].sort((a, b) => a.localeCompare(b, 'es'));
}

/** The player to embed in the ficha, or null when the link is not a video. */
export function embedUrl(link: string | null): string | null {
  const v = videoFromLink(link);
  if (!v) return null;
  return v.source === 'youtube' ? `https://www.youtube-nocookie.com/embed/${v.id}` : `https://www.instagram.com/reel/${v.id}/embed/`;
}

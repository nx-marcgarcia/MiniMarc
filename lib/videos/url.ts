/**
 * Qué enlaces son un vídeo de la sección Vídeos (sin IA, solo por la URL): reels y publicaciones
 * de Instagram y Shorts de YouTube. Los vídeos normales de YouTube (watch, youtu.be, live) no lo
 * son: siguen siendo un Enlace «Por ver». La URL sale normalizada, sin parámetros de seguimiento,
 * para reconocer un vídeo repetido. Puro: lo usan la captura, Telegram y la UI.
 */
import { extractUrls, safeHref } from '@/lib/links/linkify';

export type VideoSource = 'instagram' | 'youtube';
export type VideoUrl = { source: VideoSource; id: string; url: string };

export const VIDEO_CATEGORIES = ['Recetas', 'Fit', 'Trucos de cocina', 'Coche', 'Otros'] as const;
export const OTHER_CATEGORY = 'Otros';

export const VIDEO_SOURCE_LABEL: Record<VideoSource, string> = { instagram: 'Instagram', youtube: 'YouTube' };

function parse(raw: string): URL | null {
  const href = safeHref(raw.trim());
  if (!href) return null;
  try {
    return new URL(href);
  } catch {
    return null;
  }
}

const hostOf = (u: URL) => u.hostname.toLowerCase().replace(/^(www|m)\./, '');

export function parseVideoUrl(raw: string): VideoUrl | null {
  const u = parse(raw);
  if (!u) return null;
  const host = hostOf(u);
  const segs = u.pathname.split('/').filter(Boolean);
  if (host === 'instagram.com') {
    // /reel/<code>, /reels/<code>, /p/<code>, /tv/<code>, también precedidos del nombre de la cuenta.
    const at = segs.findIndex((s) => ['reel', 'reels', 'p', 'tv'].includes(s.toLowerCase()));
    const code = at >= 0 ? segs[at + 1] : undefined;
    if (!code || !/^[A-Za-z0-9_-]+$/.test(code)) return null;
    return { source: 'instagram', id: code, url: `https://www.instagram.com/reel/${code}/` };
  }
  if (host === 'youtube.com' && segs[0]?.toLowerCase() === 'shorts') {
    const id = segs[1];
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return null;
    return { source: 'youtube', id, url: `https://www.youtube.com/shorts/${id}` };
  }
  return null;
}

/** Un vídeo normal de YouTube (no un Short): lo que Telegram no guarda. */
export function isPlainYouTube(raw: string): boolean {
  const u = parse(raw);
  if (!u) return false;
  const host = hostOf(u);
  if (host === 'youtu.be') return true;
  if (host !== 'youtube.com') return false;
  const first = u.pathname.split('/').filter(Boolean)[0]?.toLowerCase();
  return first === 'watch' || first === 'live';
}

/** El primer enlace de vídeo de un texto (lo que comparte Instagram o YouTube suele llevar más palabras). */
export function findVideoUrl(text: string): VideoUrl | null {
  for (const u of extractUrls(text)) {
    const v = parseVideoUrl(u);
    if (v) return v;
  }
  return null;
}

/**
 * El vídeo de un elemento por su enlace, para procesarlo. Acepta también un vídeo normal de
 * YouTube (watch, youtu.be, live): llega así cuando Marc mueve un Enlace a Vídeos a mano.
 */
export function videoFromLink(link: string | null): VideoUrl | null {
  if (!link) return null;
  const v = parseVideoUrl(link);
  if (v) return v;
  const u = parse(link);
  if (!u || !isPlainYouTube(link)) return null;
  const host = hostOf(u);
  const segs = u.pathname.split('/').filter(Boolean);
  const id = host === 'youtu.be' ? segs[0] : segs[0]?.toLowerCase() === 'live' ? segs[1] : u.searchParams.get('v');
  return id && /^[A-Za-z0-9_-]+$/.test(id) ? { source: 'youtube', id, url: link } : null;
}

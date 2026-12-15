/** Lo que Telegram dice de un vídeo (HTML del Bot API). Puro. */
import { escapeHtml } from '@/lib/resurfacing/messages';
import type { VideoNotice } from './process';

export const videoHref = (appUrl: string, id: string) => `${appUrl}/videos?item=${encodeURIComponent(id)}`;

const openLink = (appUrl: string, id: string) => `<a href="${escapeHtml(videoHref(appUrl, id))}">Abrir la ficha</a>`;

export function noticeHtml(n: VideoNotice, appUrl: string): string {
  const { item } = n;
  switch (n.kind) {
    case 'done': {
      const category = typeof item.data.category === 'string' && item.data.category ? ` · ${escapeHtml(item.data.category)}` : '';
      return `Guardado: <b>${escapeHtml(item.title)}</b>${category}\n${openLink(appUrl, item.id)}`;
    }
    case 'failed':
      return `No he podido procesar el vídeo. Lo tienes guardado con su enlace; en su ficha puedes darle a Reintentar.\n${openLink(appUrl, item.id)}`;
    case 'not_video':
      return `No es un vídeo: lo he guardado en Enlaces.`;
    case 'cookies':
      return 'Instagram pide renovar la sesión: actualiza las cookies (docs/videos.md)';
  }
}

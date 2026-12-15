/**
 * Server wiring of Vídeos: the real ProcessDeps (service-role client scoped to the user, Gemini,
 * YouTube oEmbed, the `photos` bucket, GitHub and Telegram) and `withServerVideos`, which runs the
 * processing after the response (`after`), so a save never waits for the AI. Server only.
 */
import { after } from 'next/server';
import { createGeminiProvider } from '@/lib/ai/gemini';
import { revalidateUser } from '@/lib/cache/server';
import { WRITES } from '@/lib/cache/tags';
import { createSupabaseBackend } from '@/lib/db/backend';
import { createSupabaseItemsRepo, type ItemsRepo } from '@/lib/db/items';
import { createSupabasePhotosRepo } from '@/lib/db/photos';
import { createSupabaseTagsRepo } from '@/lib/db/tags';
import { createVideoCategoriesRepo, videoCategories } from '@/lib/db/videoCategories';
import { createSupabasePhotoStorage, photoPath } from '@/lib/photos/storage';
import { createAdminClient } from '@/lib/supabase/admin';
import { createTelegramClient } from '@/lib/telegram/client';
import { appUrlFromEnv, telegramFromEnv } from '@/lib/telegram/env';
import { dispatchVideo, githubFromEnv } from './github';
import { noticeHtml } from './notify';
import { processVideo, type ImageBlob, type ProcessDeps } from './process';
import { withVideoProcessing } from './schedule';

const FETCH_TIMEOUT_MS = 5000;
const MAX_COVER_BYTES = 2_000_000;

async function youtubeInfo(url: string): Promise<{ title: string | null; author: string | null; thumbnail: string | null }> {
  const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`oEmbed HTTP ${res.status}`);
  const j = (await res.json()) as { title?: unknown; author_name?: unknown; thumbnail_url?: unknown };
  const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  return { title: s(j.title), author: s(j.author_name), thumbnail: s(j.thumbnail_url) };
}

/** Only YouTube's image host: the URL comes from oEmbed, never from a user. */
async function fetchImage(url: string): Promise<ImageBlob | null> {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !/(^|\.)ytimg\.com$/.test(u.hostname)) return null;
  const res = await fetch(u, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), cache: 'no-store' });
  if (!res.ok) return null;
  const body = await res.blob();
  if (body.size === 0 || body.size > MAX_COVER_BYTES) return null;
  return { body, contentType: res.headers.get('content-type')?.split(';')[0] || 'image/jpeg' };
}

export function serverProcessDeps(userId: string): ProcessDeps {
  const admin = createAdminClient();
  const backend = createSupabaseBackend(admin, { userId });
  const tags = createSupabaseTagsRepo(admin, { userId });
  const photos = createSupabasePhotosRepo(admin, { userId });
  const storage = createSupabasePhotoStorage(admin, { userId });
  const tg = telegramFromEnv(process.env);
  const appUrl = appUrlFromEnv(process.env);
  return {
    items: createSupabaseItemsRepo(admin, { userId }),
    ai: createGeminiProvider(),
    categories: async () => videoCategories(await createVideoCategoriesRepo(admin, userId).get().catch(() => [])),
    tags: { list: async () => (await tags.listTags()).map((t) => t.name), upsert: (names) => tags.upsertTags(names) },
    youtubeInfo,
    fetchImage,
    async saveCover(itemId, image) {
      if ((await photos.listPhotos(itemId)).length > 0) return;
      const ext = image.contentType === 'image/webp' ? 'webp' : image.contentType === 'image/png' ? 'png' : 'jpg';
      const path = photoPath(userId, itemId, ext);
      await storage.upload(path, image.body, image.contentType);
      try {
        // Already "read": the analysis says more than the AI would read in a cover.
        await backend.insert('item_photos', { item_id: itemId, path, text_read_at: new Date().toISOString() });
      } catch {
        await photos.addPhoto({ itemId, path, width: null, height: null }); // before 0017
      }
    },
    async dispatch(item) {
      const gh = githubFromEnv(process.env);
      if (!gh) throw new Error('Falta GITHUB_DISPATCH_TOKEN');
      await dispatchVideo(gh, item);
    },
    async notify(n) {
      if (!tg) return;
      await createTelegramClient(tg.token).sendMessage({ chatId: tg.chatId, html: noticeHtml(n, appUrl) });
    },
    now: () => new Date(),
  };
}

/** Processes a pending video after the response, then expires the user's lists. */
export function scheduleVideo(userId: string, itemId: string, run: (task: () => Promise<void>) => void = after): void {
  run(async () => {
    try {
      await processVideo(serverProcessDeps(userId), itemId);
    } catch (err) {
      console.error('video processing failed:', err instanceof Error ? err.name : 'unknown error');
    } finally {
      revalidateUser(userId, WRITES.item);
    }
  });
}

/** `repo`, plus the processing of every video a save leaves pending (new, moved to Vídeos, retried). */
export function withServerVideos(repo: ItemsRepo, userId: string): ItemsRepo {
  return withVideoProcessing(repo, (item) => scheduleVideo(userId, item.id));
}

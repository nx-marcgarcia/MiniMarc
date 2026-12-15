/**
 * `POST /api/videos/ingest`, testable: the Instagram workflow (.github/workflows/video.yml) sends
 * here the video it uploaded to Gemini's Files API, or why it could not. Protected by
 * VIDEO_INGEST_SECRET (Bearer, compared in constant time). The analysis runs after the response,
 * so the workflow does not wait for it. Only a pending Instagram video is accepted.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Item } from '@/lib/db/types';
import { analyzeVideo } from './analyze';
import { failureText, failVideo, finishVideo, LOGIN_ERROR, type ProcessDeps } from './process';

export { LOGIN_ERROR };
const MAX_COVER_B64 = 400_000; // ≈ 300 KB of jpeg
const DAY_MS = 86_400_000;

const bodySchema = z.discriminatedUnion('ok', [
  z.object({
    itemId: z.uuid(),
    ok: z.literal(true),
    fileUri: z.string().url().max(500),
    mimeType: z.string().regex(/^video\/[\w.+-]+$/),
    author: z.string().max(200).optional(),
    caption: z.string().max(5000).optional(),
    durationSec: z.number().nonnegative().max(86_400).optional(),
    cover: z.string().max(MAX_COVER_B64).optional(),
  }),
  z.object({ itemId: z.uuid(), ok: z.literal(false), reason: z.enum(['login', 'not_video', 'failed']) }),
]);

export interface IngestDeps {
  /** VIDEO_INGEST_SECRET; absent = every request is refused. */
  secret: string | undefined;
  process: ProcessDeps;
  after: (task: () => Promise<void>) => void;
}

const digest = (s: string) => createHash('sha256').update(s).digest();

function authorized(header: string | null, secret: string | undefined): boolean {
  if (!secret) return false;
  return timingSafeEqual(digest(header ?? ''), digest(`Bearer ${secret}`));
}

const json = (status: number, body: unknown) => Response.json(body, { status });

async function pendingReel(deps: ProcessDeps, id: string): Promise<Item | null> {
  const item = (await deps.items.listItems({ type: 'video' })).find((i) => i.id === id && !i.deletedAt);
  // Only one waiting for the workflow: a late or repeated run never overwrites a finished or failed one.
  if (!item || item.area === 'trabajo' || item.data.source !== 'instagram' || item.data.processing !== 'pendiente') return null;
  return item;
}

export async function handleVideoIngest(req: Request, deps: IngestDeps): Promise<Response> {
  if (!authorized(req.headers.get('Authorization'), deps.secret)) return json(401, { message: 'No autorizado' });
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return json(400, { message: 'Petición no válida' });
  }
  const p = deps.process;
  const item = await pendingReel(p, body.itemId);
  if (!item) return json(404, { message: 'No hay un reel pendiente con ese id' });

  if (!body.ok) {
    if (body.reason === 'not_video') {
      const moved = await p.items.updateItem(item.id, { type: 'enlace', status: 'por_ver', data: { kind: 'video' } });
      await p.notify({ kind: 'not_video', item: moved }).catch(() => undefined);
    } else if (body.reason === 'login') {
      const since = p.now().getTime() - DAY_MS;
      const told = (await p.items.listItems({ type: 'video' })).some(
        (i) => i.data.processingError === LOGIN_ERROR && Date.parse(i.updatedAt) >= since,
      );
      const saved = await p.items.updateItem(item.id, { data: { ...item.data, processing: 'error', processingError: LOGIN_ERROR } });
      if (!told) await p.notify({ kind: 'cookies', item: saved }).catch(() => undefined);
    } else {
      await failVideo(p, item, 'No se ha podido descargar de Instagram');
    }
    return json(200, { ok: true });
  }

  const { fileUri, mimeType, author, caption, durationSec, cover } = body;
  deps.after(async () => {
    if (cover) {
      try {
        await p.saveCover(item.id, { body: new Blob([Buffer.from(cover, 'base64')]), contentType: 'image/jpeg' });
      } catch {
        // A video without its cover is still worth having.
      }
    }
    try {
      const [categories, tags] = await Promise.all([p.categories(), p.tags.list().catch(() => [])]);
      const analysis = await analyzeVideo(p.ai, { fileUri, mimeType }, { caption: caption ?? null, categories, tags });
      await finishVideo(p, item, analysis, { author, caption, durationSec });
    } catch (err) {
      console.error('video ingest failed:', err instanceof Error ? err.name : 'unknown error');
      await failVideo(p, item, failureText(err));
    }
  });
  return json(202, { ok: true });
}

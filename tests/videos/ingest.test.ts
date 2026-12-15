import { describe, expect, it } from 'vitest';
import { handleVideoIngest, LOGIN_ERROR } from '@/lib/videos/ingest';
import { saveVideo } from '@/lib/videos/save';
import { parseVideoUrl } from '@/lib/videos/url';
import { processSetup } from './fakes';

const SECRET = 's3cret';
const reel = parseVideoUrl('https://www.instagram.com/reel/X1/')!;

function setup() {
  const s = processSetup();
  const tasks: (() => Promise<void>)[] = [];
  const deps = { secret: SECRET, process: s.deps, after: (t: () => Promise<void>) => tasks.push(t) };
  const post = (body: unknown, secret = SECRET) =>
    handleVideoIngest(new Request('https://app/api/videos/ingest', { method: 'POST', headers: { Authorization: `Bearer ${secret}` }, body: JSON.stringify(body) }), deps);
  const runAfter = async () => {
    for (const t of tasks.splice(0)) await t();
  };
  return { ...s, post, runAfter };
}

describe('POST /api/videos/ingest', () => {
  it('con un secreto malo no escribe nada', async () => {
    const s = setup();
    const { item } = await saveVideo(s.items, reel, { origin: 'web' });
    const res = await s.post({ itemId: item.id, ok: true, fileUri: 'f', mimeType: 'video/mp4' }, 'malo');
    expect(res.status).toBe(401);
    await s.runAfter();
    expect(s.aiCalls).toHaveLength(0);
  });

  it('un id que no es un reel pendiente: 404', async () => {
    const s = setup();
    const { item } = await saveVideo(s.items, parseVideoUrl('https://youtube.com/shorts/abc')!, { origin: 'web' });
    expect((await s.post({ itemId: item.id, ok: true, fileUri: 'https://g/f', mimeType: 'video/mp4' })).status).toBe(404);
    expect((await s.post({ itemId: '00000000-0000-4000-8000-000000000000', ok: true, fileUri: 'https://g/f', mimeType: 'video/mp4' })).status).toBe(404);
  });

  it('un cuerpo no válido: 400', async () => {
    expect((await setup().post({ itemId: 'x' })).status).toBe(400);
  });

  it('con el vídeo: 202 y, después, analizado con su descripción, autor y portada', async () => {
    const s = setup();
    const { item } = await saveVideo(s.items, reel, { origin: 'web' });
    const res = await s.post({
      itemId: item.id,
      ok: true,
      fileUri: 'https://generativelanguage.googleapis.com/v1beta/files/abc',
      mimeType: 'video/mp4',
      author: 'fitcocina',
      caption: 'Bowl fit #pollo',
      durationSec: 42.4,
      cover: Buffer.from('jpeg').toString('base64'),
    });
    expect(res.status).toBe(202);
    await s.runAfter();
    const [done] = await s.items.listItems({ type: 'video' });
    expect(done).toMatchObject({ title: 'Bowl proteico de pollo', data: { processing: 'listo', author: 'fitcocina', caption: 'Bowl fit #pollo', durationSec: 42 } });
    expect(s.aiCalls[0]).toMatchObject({ video: { fileUri: 'https://generativelanguage.googleapis.com/v1beta/files/abc', mimeType: 'video/mp4' } });
    expect(s.covers).toEqual([item.id]);
  });

  it('no era un vídeo: pasa a Enlaces «Por ver» y Telegram lo dice', async () => {
    const s = setup();
    const { item } = await saveVideo(s.items, reel, { origin: 'web' });
    expect((await s.post({ itemId: item.id, ok: false, reason: 'not_video' })).status).toBe(200);
    const [moved] = await s.items.listItems({ type: 'enlace' });
    expect(moved).toMatchObject({ id: item.id, status: 'por_ver', data: { kind: 'video' } });
    expect(s.notices.map((n) => n.kind)).toEqual(['not_video']);
  });

  it('la sesión de Instagram caducada: error y un solo aviso de cookies en 24 h', async () => {
    const s = setup();
    const a = await saveVideo(s.items, reel, { origin: 'web' });
    const b = await saveVideo(s.items, parseVideoUrl('https://www.instagram.com/reel/Y2/')!, { origin: 'web' });
    await s.post({ itemId: a.item.id, ok: false, reason: 'login' });
    await s.post({ itemId: b.item.id, ok: false, reason: 'login' });
    const all = await s.items.listItems({ type: 'video' });
    expect(all.map((i) => i.data.processingError)).toEqual([LOGIN_ERROR, LOGIN_ERROR]);
    expect(s.notices.map((n) => n.kind)).toEqual(['cookies']);
  });

  it('otro fallo del workflow: error y aviso', async () => {
    const s = setup();
    const { item } = await saveVideo(s.items, reel, { origin: 'web' });
    await s.post({ itemId: item.id, ok: false, reason: 'failed' });
    const [failed] = await s.items.listItems({ type: 'video' });
    expect(failed.data.processing).toBe('error');
    expect(s.notices.map((n) => n.kind)).toEqual(['failed']);
  });
});

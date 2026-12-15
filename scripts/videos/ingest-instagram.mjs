// Instagram → Gemini → Mi cerebro. Runs in GitHub Actions (.github/workflows/video.yml), never in
// the app: yt-dlp downloads the reel with the cookies of a SECONDARY Instagram account, the video is
// uploaded to Gemini's Files API, and the app (POST /api/videos/ingest) does the analysis.
// No dependencies: Node 20+ (fetch). Never prints cookies, keys or the secret.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const env = (name) => {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Falta ${name}`);
  return v;
};

const ITEM_ID = env('ITEM_ID');
const VIDEO_URL = env('VIDEO_URL');
const APP_URL = env('APP_URL').replace(/\/+$/, '');
const SECRET = env('VIDEO_INGEST_SECRET');
const COOKIES_FILE = process.env.COOKIES_FILE || 'cookies.txt';
const WORK = process.env.WORK_DIR || 'video-work';
const GEMINI = 'https://generativelanguage.googleapis.com';
const MAX_COVER_BYTES = 290_000;


async function ingest(body) {
  const res = await fetch(`${APP_URL}/api/videos/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SECRET}` },
    body: JSON.stringify({ itemId: ITEM_ID, ...body }),
  });
  console.log(`ingest: HTTP ${res.status}`);
  if (!res.ok) throw new Error(`ingest HTTP ${res.status}`);
}

/** What yt-dlp's error says, as the app understands it. */
function reasonOf(stderr) {
  if (/no video in this post|no video formats found|There is no video/i.test(stderr)) return 'not_video';
  if (/login required|log in|rate-limit reached|cookies|checkpoint|not available/i.test(stderr)) return 'login';
  return 'failed';
}

function download() {
  const r = spawnSync(
    'yt-dlp',
    [
      '--cookies', COOKIES_FILE,
      '--no-playlist',
      '--no-progress',
      '-f', 'mp4/best[height<=720]/best',
      '--write-info-json',
      '--write-thumbnail',
      '--convert-thumbnails', 'jpg',
      '-o', join(WORK, 'video.%(ext)s'),
      VIDEO_URL,
    ],
    // Only what yt-dlp needs: never the Gemini key or the app's secret.
    { encoding: 'utf8', maxBuffer: 10_000_000, env: { PATH: process.env.PATH, HOME: process.env.HOME, LANG: 'C.UTF-8' } },
  );
  // yt-dlp's output names the URL, never the cookies; only the tail is printed.
  console.log((r.stderr || '').split('\n').slice(-5).join('\n'));
  if (r.status !== 0) return { error: reasonOf(r.stderr || '') };
  const files = readdirSync(WORK);
  const video = files.find((f) => /^video\.(mp4|webm|mkv|mov)$/.test(f));
  if (!video) return { error: 'not_video' };
  return { video: join(WORK, video), info: files.includes('video.info.json') ? join(WORK, 'video.info.json') : null, cover: files.includes('video.jpg') ? join(WORK, 'video.jpg') : null };
}

async function upload(path, mimeType, key) {
  const size = statSync(path).size;
  const start = await fetch(`${GEMINI}/upload/v1beta/files`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': key,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(size),
      'X-Goog-Upload-Header-Content-Type': mimeType,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: `reel-${ITEM_ID}` } }),
  });
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!start.ok || !uploadUrl) throw new Error(`Files API start HTTP ${start.status}`);
  const done = await fetch(uploadUrl, {
    method: 'POST',
    headers: { 'Content-Length': String(size), 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' },
    body: readFileSync(path),
  });
  if (!done.ok) throw new Error(`Files API upload HTTP ${done.status}`);
  const { file } = await done.json();
  // The video is processed by Gemini before it can be used.
  for (let i = 0; i < 40 && file.state !== 'ACTIVE'; i++) {
    if (file.state === 'FAILED') throw new Error('Files API: FAILED');
    await new Promise((r) => setTimeout(r, 3000));
    const res = await fetch(`${GEMINI}/v1beta/${file.name}`, { headers: { 'x-goog-api-key': key } });
    if (!res.ok) throw new Error(`Files API get HTTP ${res.status}`);
    Object.assign(file, await res.json());
  }
  if (file.state !== 'ACTIVE') throw new Error('Files API: sin procesar a tiempo');
  return { fileUri: file.uri, mimeType: file.mimeType || mimeType };
}

async function main() {
  // Inside main: a bad URL is reported to the app (ok:false), so the video does not wait forever.
  if (!/^https:\/\/www\.instagram\.com\/reel\/[A-Za-z0-9_-]+\/$/.test(VIDEO_URL)) throw new Error('URL de Instagram no válida');
  const key = env('GEMINI_API_KEY');
  if (!existsSync(COOKIES_FILE)) throw new Error('Faltan las cookies');
  const got = download();
  if (got.error) {
    console.log(`yt-dlp: ${got.error}`);
    await ingest({ ok: false, reason: got.error });
    return;
  }
  const info = got.info ? JSON.parse(readFileSync(got.info, 'utf8')) : {};
  const mimeType = got.video.endsWith('.webm') ? 'video/webm' : got.video.endsWith('.mov') ? 'video/quicktime' : 'video/mp4';
  const { fileUri, mimeType: uploadedType } = await upload(got.video, mimeType, key);
  const cover = got.cover && statSync(got.cover).size <= MAX_COVER_BYTES ? readFileSync(got.cover).toString('base64') : undefined;
  const text = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
  await ingest({
    ok: true,
    fileUri,
    mimeType: uploadedType,
    author: text(info.uploader ?? info.channel ?? info.uploader_id, 200),
    caption: text(info.description, 5000),
    durationSec: typeof info.duration === 'number' ? info.duration : undefined,
    cover,
  });
}

main().catch(async (err) => {
  console.error(`falló: ${err instanceof Error ? err.message : 'error'}`);
  try {
    await ingest({ ok: false, reason: 'failed' });
  } catch {
    // The hourly cron retries it anyway.
  }
  process.exit(1);
});

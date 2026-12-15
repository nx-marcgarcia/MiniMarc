/**
 * Analiza un Short de YouTube igual que el servidor y muestra el error completo si falla:
 *   npx tsx scripts/probe-video.ts "https://www.youtube.com/shorts/XXXXXXXXXXX"
 *   (si el CLI de tsx no puede abrir su pipe: node --import tsx scripts/probe-video.ts "…")
 *
 * Solo para diagnóstico; la app nunca lo importa. Lee .env.local como `next dev`, usa
 * GEMINI_VIDEO_MODEL si está puesto y nunca imprime la clave.
 */
import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import { createGeminiProvider } from '@/lib/ai/gemini';
import { analyzeVideo, VIDEO_TIMEOUT_MS } from '@/lib/videos/analyze';
import { failureText } from '@/lib/videos/process';
import { videoFromLink, VIDEO_CATEGORIES } from '@/lib/videos/url';

loadEnvConfig(path.resolve(__dirname, '..'));

async function main() {
  const link = process.argv[2];
  const video = videoFromLink(link ?? null);
  if (!video || video.source !== 'youtube') {
    console.error('Pasa un enlace de YouTube (Short o vídeo normal).');
    process.exit(1);
  }
  const fileUri = `https://www.youtube.com/watch?v=${video.id}`;
  console.log(`Modelo: ${process.env.GEMINI_VIDEO_MODEL || process.env.GEMINI_MODEL || '(el de por defecto)'}`);
  console.log(`Vídeo:  ${fileUri}\n`);
  const started = Date.now();
  try {
    const analysis = await analyzeVideo(
      createGeminiProvider({ timeoutMs: VIDEO_TIMEOUT_MS }),
      { fileUri },
      { caption: null, categories: VIDEO_CATEGORIES, tags: [] },
    );
    console.log(`OK en ${((Date.now() - started) / 1000).toFixed(1)} s\n`);
    console.log(JSON.stringify(analysis, null, 2));
  } catch (err) {
    const e = err as { name?: string; status?: unknown; message?: string };
    console.error(`FALLO en ${((Date.now() - started) / 1000).toFixed(1)} s`);
    console.error(`Lo que vería Marc: ${failureText(err)}`);
    console.error(`name:    ${e?.name ?? '?'}`);
    if (e?.status != null) console.error(`status:  ${String(e.status)}`);
    console.error(`message: ${e?.message ?? String(err)}`);
    process.exit(1);
  }
}

void main();

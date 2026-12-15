/**
 * Diagnóstico de Vídeos. Dos modos:
 *   npx tsx scripts/probe-video.ts "https://www.youtube.com/shorts/XXXXXXXXXXX"
 *     Solo el análisis con Gemini, sin tocar la base de datos.
 *   npx tsx scripts/probe-video.ts --item "https://www.youtube.com/shorts/XXXXXXXXXXX"
 *     Procesa de verdad el vídeo guardado con ese enlace, con las mismas piezas que el servidor
 *     (Supabase, categorías, tags, portada, Telegram), y muestra el error completo si falla.
 *   (si el CLI de tsx no puede abrir su pipe: node --import tsx scripts/probe-video.ts …)
 *
 * Solo para diagnóstico; la app nunca lo importa. Lee .env.local como `next dev` y nunca imprime claves.
 */
import path from 'node:path';
import { loadEnvConfig } from '@next/env';

loadEnvConfig(path.resolve(__dirname, '..'));

function explain(err: unknown) {
  const e = err as { name?: string; status?: unknown; message?: string; issues?: unknown; stack?: string };
  console.error(`name:    ${e?.name ?? '?'}`);
  if (e?.status != null) console.error(`status:  ${String(e.status)}`);
  console.error(`message: ${e?.message ?? String(err)}`);
  if (e?.stack) console.error(`\n${e.stack.split('\n').slice(1, 8).join('\n')}`);
}

async function analyzeOnly(link: string) {
  const { createGeminiProvider } = await import('@/lib/ai/gemini');
  const { analyzeVideo, VIDEO_TIMEOUT_MS } = await import('@/lib/videos/analyze');
  const { failureText } = await import('@/lib/videos/process');
  const { videoFromLink, VIDEO_CATEGORIES } = await import('@/lib/videos/url');
  const video = videoFromLink(link);
  if (!video || video.source !== 'youtube') throw new Error('Pasa un enlace de YouTube (Short o vídeo normal).');
  const fileUri = `https://www.youtube.com/watch?v=${video.id}`;
  console.log(`Modelo: ${process.env.GEMINI_VIDEO_MODEL || process.env.GEMINI_MODEL || '(el de por defecto)'}`);
  console.log(`Vídeo:  ${fileUri}\n`);
  const started = Date.now();
  try {
    const analysis = await analyzeVideo(createGeminiProvider({ timeoutMs: VIDEO_TIMEOUT_MS }), { fileUri }, { caption: null, categories: VIDEO_CATEGORIES, tags: [] });
    console.log(`OK en ${((Date.now() - started) / 1000).toFixed(1)} s\n`);
    console.log(JSON.stringify(analysis, null, 2));
  } catch (err) {
    console.error(`FALLO en ${((Date.now() - started) / 1000).toFixed(1)} s · Marc vería: ${failureText(err)}`);
    explain(err);
    process.exit(1);
  }
}

async function processItem(link: string) {
  const { createAdminClient } = await import('@/lib/supabase/admin');
  const { isAllowedEmail } = await import('@/lib/auth/allowlist');
  const { serverProcessDeps } = await import('@/lib/videos/server');
  const { processVideo } = await import('@/lib/videos/process');
  const { videoFromLink } = await import('@/lib/videos/url');

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 50 });
  if (error) throw new Error(`listUsers: ${error.message}`);
  const userId = data.users.find((u) => isAllowedEmail(u.email))?.id;
  if (!userId) throw new Error('No hay usuario con ALLOWED_EMAIL');

  const want = videoFromLink(link);
  if (!want) throw new Error('Ese enlace no es un vídeo.');
  const deps = serverProcessDeps(userId);
  const item = (await deps.items.listItems({ type: 'video' })).find((i) => !i.deletedAt && videoFromLink(i.link)?.id === want.id);
  if (!item) throw new Error('No hay ningún vídeo guardado con ese enlace.');
  console.log(`Vídeo guardado: ${item.id} · «${item.title}» · ${String(item.data.processing)} · ${String(item.data.processingError ?? '')}\n`);

  // Cada pieza del servidor, envuelta para ver cuál lanza (processVideo se traga el error).
  const traced = <A extends unknown[], R>(name: string, fn: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => {
    try {
      const r = await fn(...a);
      console.log(`  ✓ ${name}`);
      return r;
    } catch (err) {
      console.error(`  ✗ ${name}`);
      explain(err);
      throw err;
    }
  };
  const outcome = await processVideo(
    {
      ...deps,
      items: { listItems: deps.items.listItems, updateItem: traced('updateItem', deps.items.updateItem) },
      ai: { ...deps.ai, generateJson: traced('Gemini', deps.ai.generateJson.bind(deps.ai)) as typeof deps.ai.generateJson },
      categories: traced('categorías', deps.categories),
      tags: { list: traced('tags.list', deps.tags.list), upsert: traced('tags.upsert', deps.tags.upsert) },
      youtubeInfo: traced('oEmbed', deps.youtubeInfo),
      saveCover: traced('portada', deps.saveCover),
      notify: traced('Telegram', deps.notify),
    },
    item.id,
  );
  console.log(`\nResultado: ${outcome}`);
}

async function main() {
  const args = process.argv.slice(2);
  const itemMode = args[0] === '--item';
  const link = itemMode ? args[1] : args[0];
  if (!link) {
    console.error('Uso: npx tsx scripts/probe-video.ts [--item] "<enlace>"');
    process.exit(1);
  }
  try {
    await (itemMode ? processItem(link) : analyzeOnly(link));
  } catch (err) {
    explain(err);
    process.exit(1);
  }
}

void main();

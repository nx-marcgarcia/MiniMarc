import { connection } from 'next/server';
import { madridToday } from '@/lib/actions/today';
import { listApiTokens } from '@/lib/auth/tokens';
import { createSupabaseBackend } from '@/lib/db/backend';
import { createSettingsRepo } from '@/lib/db/settings';
import { collectExport, exportFilename, serializeExport, type ExportFormat } from '@/lib/export/serialize';
import { downloadPhoto } from '@/lib/photos/download';
import { createClient, requireUser } from '@/lib/supabase/server';

/** Ajustes → "Tus datos": downloads everything (JSON) or the items (CSV). Session only. */
export async function GET(request: Request) {
  await connection();
  const user = await requireUser();
  const param = new URL(request.url).searchParams.get('fmt') ?? 'json';
  if (param !== 'json' && param !== 'csv' && param !== 'full') {
    return Response.json({ error: 'fmt debe ser json, csv o full' }, { status: 400 });
  }
  // «Copia completa»: the JSON plus every photo's image, so a restore brings the photos back too.
  const full = param === 'full';
  const fmt: ExportFormat = full ? 'json' : param;
  const client = await createClient();
  const data = await collectExport({
    // Session client: RLS limits every row to Marc's.
    backend: createSupabaseBackend(client),
    settings: () => createSettingsRepo(client, user.id).get(),
    tokens: () => listApiTokens(),
  });
  if (full) data.photoFiles = await readPhotoFiles(client, user.id, data.photos.map((p) => p.path));
  // CSV: UTF-8 BOM so spreadsheet apps read the accents correctly.
  const body = fmt === 'csv' ? `\uFEFF${serializeExport(data, 'csv')}` : serializeExport(data, 'json');
  return new Response(body, {
    headers: {
      'Content-Type': fmt === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${exportFilename(madridToday(), fmt, full)}"`,
      'Cache-Control': 'no-store',
    },
  });
}

/** The images of the photos, one by one (a missing one is left out, never the whole copy). */
async function readPhotoFiles(client: Awaited<ReturnType<typeof createClient>>, userId: string, paths: string[]) {
  const out: Record<string, { mimeType: string; data: string }> = {};
  for (const path of paths) {
    try {
      out[path] = await downloadPhoto(client, userId, path);
    } catch {
      // Already gone from storage: the copy says so by not having it.
    }
  }
  return out;
}

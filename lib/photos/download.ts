/** Server only: reads photo images for the AI (photo text) and the «copia completa». */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isPhotoPathFor, PHOTO_BUCKET } from './storage';

const MIME_BY_EXT: Record<string, string> = { webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic' };

/** A photo as base64 for the AI (reading its text). Service-role client scoped to `userId`. */
export async function downloadPhoto(client: SupabaseClient, userId: string, path: string): Promise<{ mimeType: string; data: string }> {
  if (!isPhotoPathFor(path, userId)) throw new Error('Ruta de foto fuera de la carpeta del usuario');
  const { data, error } = await client.storage.from(PHOTO_BUCKET).download(path);
  if (error || !data) throw new Error(`download photo: ${error?.message ?? 'vacía'}`);
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return { mimeType: data.type || MIME_BY_EXT[ext] || 'image/jpeg', data: Buffer.from(await data.arrayBuffer()).toString('base64') };
}

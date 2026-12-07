/**
 * Texto de fotos y documentos (0017): the cron reads, with the AI, the visible text of photos not
 * read yet, and keeps it on the item (`photo_text`, all its photos together) so the text search
 * and the búsqueda por significado find it. Never a photo of a Trabajo item, deleted items
 * neither. A photo without text is marked read too, so it is not sent again.
 */
import type { AiImage, AiProvider } from '@/lib/ai/provider';
import type { DbBackend } from '@/lib/db/backend';
import type { ItemsRepo } from '@/lib/db/items';
import { isWorkItem } from './index';

/** Photos read per pass: one AI call each. */
export const PHOTOS_PER_PASS = 5;
const PHOTO_TEXT_MAX = 4000;
export const NO_TEXT = 'SIN_TEXTO';

export const PHOTO_PROMPT = `Transcribe todo el texto legible de esta imagen (un ticket, una factura, una etiqueta, una página, una pizarra…), tal cual, en su idioma, sin comentarios ni formato. Si no hay texto legible, responde exactamente ${NO_TEXT}.`;

export type PhotoTextDeps = {
  backend: DbBackend;
  items: Pick<ItemsRepo, 'listItems' | 'updateItem'>;
  workProjectIds: () => Promise<Set<string>>;
  read: (path: string) => Promise<AiImage>;
  ai: Pick<AiProvider, 'generateText'>;
  now: () => Date;
  perPass?: number;
};

const missingColumn = (e: unknown) => /text_read_at|photo_text|column .* does not exist/i.test(e instanceof Error ? e.message : '');

/** Cleans what the model said: no "SIN_TEXTO", no surrounding blanks, capped. */
export function cleanPhotoText(raw: string): string {
  const t = raw.trim();
  return t === NO_TEXT || t.length === 0 ? '' : t.slice(0, PHOTO_TEXT_MAX);
}

/** Returns how many photos were read. Before 0017 (no column) it does nothing. */
export async function readPhotoTexts(deps: PhotoTextDeps): Promise<number> {
  let unread;
  try {
    unread = await deps.backend.select('item_photos', { isNull: ['text_read_at'] });
  } catch (e) {
    if (missingColumn(e)) return 0;
    throw e;
  }
  if (unread.length === 0) return 0;
  const [items, work] = await Promise.all([deps.items.listItems(), deps.workProjectIds()]);
  const byId = new Map(items.map((i) => [i.id, i]));
  const todo = unread
    .filter((p) => {
      const item = byId.get(String(p.item_id));
      return item !== undefined && !isWorkItem(item, work);
    })
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, deps.perPass ?? PHOTOS_PER_PASS);

  let read = 0;
  for (const photo of todo) {
    const itemId = String(photo.item_id);
    const text = cleanPhotoText(await deps.ai.generateText(PHOTO_PROMPT, { image: await deps.read(String(photo.path)), timeoutMs: 20_000 }));
    if (text) {
      // The item may have changed since the list was read (another photo this same pass).
      const item = byId.get(itemId)!;
      const photoText = [item.photoText, text].filter(Boolean).join('\n\n').slice(0, PHOTO_TEXT_MAX);
      byId.set(itemId, await deps.items.updateItem(itemId, { photoText }));
    }
    await deps.backend.update('item_photos', String(photo.id), { text_read_at: deps.now().toISOString() });
    read++;
  }
  return read;
}

/**
 * After a photo is deleted: its text must not stay on the item. The item's photo text is cleared
 * and its other photos are marked unread, so the next pass reads them again. Before 0017, nothing.
 */
export async function forgetPhotoText(deps: { backend: DbBackend; items: Pick<ItemsRepo, 'updateItem'> }, itemId: string): Promise<void> {
  const { backend } = deps;
  try {
    await deps.items.updateItem(itemId, { photoText: null });
  } catch (e) {
    if (missingColumn(e)) return;
    throw e;
  }
  for (const photo of await backend.select('item_photos', { eq: { item_id: itemId } })) {
    await backend.update('item_photos', String(photo.id), { text_read_at: null });
  }
}

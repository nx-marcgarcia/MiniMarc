/**
 * Las categorías de vídeo que añade Marc (settings.video_categories, 0021). Las fijas viven en
 * lib/videos/url.ts. Sin 0021 se lee una lista vacía y guardar dice que falta la migración.
 * Un repo aparte de lib/db/settings.ts: solo esta columna.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { UserError } from '@/lib/actions/result';
import { OTHER_CATEGORY, VIDEO_CATEGORIES } from '@/lib/videos/url';

export interface VideoCategoriesRepo {
  /** Solo las de Marc. */
  get(): Promise<string[]>;
  set(list: string[]): Promise<void>;
}

export const MISSING_0021 = 'Aplica la migración 0021 para guardar categorías';

/** Las fijas más las de Marc, sin repetir (sin mayúsculas), con «Otros» al final. */
export function videoCategories(extra: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const c of [...VIDEO_CATEGORIES.filter((c) => c !== OTHER_CATEGORY), ...extra, OTHER_CATEGORY]) {
    const name = c.trim().slice(0, 40);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return [...out.filter((c) => c !== OTHER_CATEGORY), OTHER_CATEGORY];
}

/** Lo que Marc escribió, limpio: sin vacíos, sin las fijas, sin repetir. */
export function cleanExtraCategories(list: readonly string[]): string[] {
  const fixed = new Set(VIDEO_CATEGORIES.map((c) => c.toLowerCase()));
  return videoCategories(list).filter((c) => !fixed.has(c.toLowerCase()));
}

const missingColumn = (e: { code?: string; message?: string } | null) => e?.code === '42703' || /video_categories/.test(e?.message ?? '');

export function createVideoCategoriesRepo(client: SupabaseClient, userId: string): VideoCategoriesRepo {
  return {
    async get() {
      const res = await client.from('settings').select('video_categories').eq('user_id', userId).maybeSingle();
      if (res.error) {
        if (missingColumn(res.error)) return [];
        throw new Error(`select video_categories: ${res.error.message}`);
      }
      const v = (res.data as { video_categories?: unknown } | null)?.video_categories;
      return Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string') : [];
    },
    async set(list) {
      const res = await client.from('settings').update({ video_categories: cleanExtraCategories(list) }).eq('user_id', userId);
      if (res.error) {
        if (missingColumn(res.error)) throw new UserError(MISSING_0021);
        throw new Error(`update video_categories: ${res.error.message}`);
      }
    },
  };
}

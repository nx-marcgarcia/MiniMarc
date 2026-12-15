import type { AiProvider } from '@/lib/ai/provider';
import { createItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import type { VideoAnalysis } from '@/lib/videos/analyze';
import type { ProcessDeps, VideoNotice } from '@/lib/videos/process';
import { VIDEO_CATEGORIES } from '@/lib/videos/url';

export const NOW = new Date('2026-12-14T10:00:00.000Z');

export const ANALYSIS: VideoAnalysis = {
  title: 'Bowl proteico de pollo',
  category: 'Fit',
  tags: ['pollo', 'airfryer'],
  summary: 'Pollo a la airfryer 12 min a 200 °C con arroz.',
  isRecipe: true,
  ingredients: ['200 g de pechuga'],
  steps: ['Cortar el pollo', 'Airfryer 12 min'],
  transcript: 'Hoy hacemos un bowl…',
};

/** Process deps over an in-memory repo; `ai` answers ANALYSIS unless `fail` is set. */
export function processSetup(opts: { fail?: Error; analysis?: Partial<VideoAnalysis> } = {}) {
  const db = createMemoryBackend({ now: () => NOW });
  const items = createItemsRepo(db, { now: () => NOW });
  const aiCalls: unknown[] = [];
  const ai: AiProvider = {
    async generateJson(_prompt, schema, callOpts) {
      aiCalls.push(callOpts);
      if (opts.fail) throw opts.fail;
      return schema.parse({ ...ANALYSIS, ...opts.analysis });
    },
    generateText: async () => '',
  };
  const notices: VideoNotice[] = [];
  const covers: string[] = [];
  const dispatched: string[] = [];
  const deps: ProcessDeps = {
    items,
    ai,
    categories: async () => [...VIDEO_CATEGORIES],
    tags: { list: async () => ['pollo'], upsert: async (names) => names.map((n) => n.toLowerCase()) },
    youtubeInfo: async () => ({ title: 'Bowl FIT en 10 min', author: 'FitCocina', thumbnail: 'https://i.ytimg.com/vi/abc/hqdefault.jpg' }),
    fetchImage: async () => ({ body: new Blob(['x']), contentType: 'image/jpeg' }),
    saveCover: async (itemId) => {
      covers.push(itemId);
    },
    dispatch: async (item) => {
      dispatched.push(item.id);
    },
    notify: async (n) => {
      notices.push(n);
    },
    now: () => NOW,
  };
  return { deps, items, db, aiCalls, notices, covers, dispatched };
}

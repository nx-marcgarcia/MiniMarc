/**
 * El análisis de un vídeo con la IA: una llamada que ve el vídeo (audio y fotogramas, porque
 * muchos reels de recetas no tienen voz, solo música y texto en pantalla) más la descripción del
 * post, y devuelve lo que hace falta para no tener que verlo. La salida se valida con zod; lo que
 * se puede arreglar (categoría desconocida, tags con #) se arregla en vez de fallar.
 */
import { z } from 'zod';
import type { AiProvider, AiVideo } from '@/lib/ai/provider';
import { jsonSchemaForModel } from '@/lib/ai/schema';
import { OTHER_CATEGORY } from './url';

/** Ver un vídeo lleva más que clasificar una frase. */
export const VIDEO_TIMEOUT_MS = 90_000;
const TITLE_MAX = 200;
const MAX_TAGS = 8;
const CAPTION_IN_PROMPT = 2000;

export type VideoAnalysis = {
  title: string;
  category: string;
  tags: string[];
  summary: string;
  isRecipe: boolean;
  ingredients: string[];
  steps: string[];
  transcript: string;
};

const list = z
  .array(z.string())
  .nullish()
  .transform((a) => (a ?? []).map((s) => s.trim()).filter(Boolean));

const modelSchema = z.object({
  title: z.string(),
  category: z.string(),
  tags: list,
  summary: z.string().min(1),
  isRecipe: z.boolean().nullish(),
  ingredients: list,
  steps: list,
  transcript: z.string().nullish(),
});

const VIDEO_JSON_SCHEMA = jsonSchemaForModel(modelSchema);

export function videoPrompt(ctx: { caption: string | null; categories: readonly string[]; tags: readonly string[] }): string {
  const caption = ctx.caption?.trim() ? ctx.caption.trim().slice(0, CAPTION_IN_PROMPT) : '(sin descripción)';
  return `Mira este vídeo corto (reel o Short) entero: escucha el audio y lee el texto en pantalla de los fotogramas, porque muchos no tienen voz, solo música y texto. Quien lo guarda quiere no tener que volver a verlo.

Descripción del post:
"""
${caption}
"""

Devuelve un JSON con:
- title: título corto y claro de lo que es (p. ej. «Bowl proteico de pollo», «Limpiar los faros del coche»), en español.
- category: exactamente una de: ${ctx.categories.join(', ')}. Si no encaja ninguna, «${OTHER_CATEGORY}».
- tags: de 2 a 6 etiquetas cortas en minúsculas y sin #, reutilizando estas si encajan: ${ctx.tags.length ? ctx.tags.slice(0, 80).join(', ') : '(ninguna)'}.
- summary: resumen directo y completo, en español, para no tener que ver el vídeo: qué es, cómo se hace, cantidades, tiempos, temperaturas y los trucos clave. Sin relleno.
- isRecipe: true si es una receta de cocina.
- ingredients: solo si es receta, los ingredientes con cantidades si se dicen o se ven (en español). Si no, [].
- steps: los pasos numerables en orden (en español), si es una receta o un tutorial. Si no, [].
- transcript: lo que se dice y el texto en pantalla, tal cual, en su idioma original. Vacío si no hay ni voz ni texto.

Todo en español aunque el vídeo esté en otro idioma, salvo transcript.`;
}

export function parseAnalysis(raw: unknown, categories: readonly string[]): VideoAnalysis {
  const m = modelSchema.parse(raw);
  const category = categories.find((c) => c.toLowerCase() === m.category.trim().toLowerCase()) ?? OTHER_CATEGORY;
  const tags = [...new Set(m.tags.map((t) => t.replace(/^#+/, '').trim().toLowerCase()).filter(Boolean))].slice(0, MAX_TAGS);
  const isRecipe = m.isRecipe === true;
  return {
    title: (m.title.trim() || 'Vídeo').slice(0, TITLE_MAX),
    category,
    tags,
    summary: m.summary.trim(),
    isRecipe,
    ingredients: isRecipe ? m.ingredients : [],
    steps: m.steps,
    transcript: (m.transcript ?? '').trim(),
  };
}

export async function analyzeVideo(
  ai: AiProvider,
  video: AiVideo,
  ctx: { caption: string | null; categories: readonly string[]; tags: readonly string[] },
): Promise<VideoAnalysis> {
  const raw = await ai.generateJson(videoPrompt(ctx), modelSchema, {
    jsonSchema: VIDEO_JSON_SCHEMA,
    timeoutMs: VIDEO_TIMEOUT_MS,
    video,
    ...(process.env.GEMINI_VIDEO_MODEL && { model: process.env.GEMINI_VIDEO_MODEL }),
  });
  return parseAnalysis(raw, ctx.categories);
}

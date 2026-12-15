import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { ZodType } from 'zod';
import type { AiCallOptions, AiImage, AiProvider, AiVideo, Embedder, EmbedPurpose } from '@/lib/ai/provider';
import { DEFAULT_TZ, toMadrid } from '@/lib/time';

// The only module allowed to import the Gemini SDK (enforced by tests/ai/gemini.test.ts).
// Never log prompts, responses or the key here.

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_TIMEOUT_MS = 8000;
export const DEFAULT_DAILY_CAP = 200;

/**
 * How long the model may reason before answering. 'DEFAULT' sends nothing and lets the model
 * decide, which is what it has always done; `GEMINI_THINKING` pins a level without a deploy.
 * Measured, not assumed: asking for MINIMAL made this model *slower*, not faster, so the knob
 * exists to measure (scripts/probe-classify.ts) rather than to tune blindly.
 */
export type ThinkingLevelName = 'DEFAULT' | 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH';
const THINKING_LEVELS: readonly string[] = ['DEFAULT', 'MINIMAL', 'LOW', 'MEDIUM', 'HIGH'];
export const DEFAULT_THINKING: ThinkingLevelName = 'DEFAULT';

export type GenerateRequest = {
  model: string;
  prompt: string;
  json: boolean;
  /** JSON Schema the answer must match, when the caller has one. */
  jsonSchema?: unknown;
  thinking: ThinkingLevelName;
  /** Sent before the prompt (reading the text of a photo). */
  image?: AiImage;
  /** Sent before the prompt (Vídeos: a YouTube URL or a Files API file). */
  video?: AiVideo;
};
/** One SDK call returning the response text. Injectable so tests never touch the network. */
export type GenerateFn = (req: GenerateRequest, signal: AbortSignal) => Promise<string>;

/** Calls per Madrid day, in memory, per server instance. */
export type DailyCounter = { day: string; count: number };
export const createDailyCounter = (): DailyCounter => ({ day: '', count: 0 });
const sharedCounter = createDailyCounter();

export type GeminiOptions = {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  dailyCap?: number;
  thinking?: ThinkingLevelName;
  generate?: GenerateFn;
  counter?: DailyCounter;
  now?: () => Date;
};

function sdkGenerate(apiKey: string | undefined): GenerateFn {
  let client: GoogleGenAI | undefined;
  return async ({ model, prompt, json, jsonSchema, thinking, image, video }, signal) => {
    if (!apiKey) throw new Error('Falta GEMINI_API_KEY');
    client ??= new GoogleGenAI({ apiKey });
    const res = await client.models.generateContent({
      model,
      contents: video
        ? [{ role: 'user', parts: [{ fileData: { fileUri: video.fileUri, ...(video.mimeType && { mimeType: video.mimeType }) } }, { text: prompt }] }]
        : image
          ? [{ role: 'user', parts: [{ inlineData: { mimeType: image.mimeType, data: image.data } }, { text: prompt }] }]
          : prompt,
      config: {
        abortSignal: signal,
        // 'DEFAULT' sends nothing: the model decides, as before this option existed.
        ...(thinking === 'DEFAULT' ? {} : { thinkingConfig: { thinkingLevel: ThinkingLevel[thinking] } }),
        ...(json ? { responseMimeType: 'application/json' } : {}),
        ...(json && jsonSchema ? { responseJsonSchema: jsonSchema } : {}),
      },
    });
    const text = res.text;
    if (!text) throw new Error('Respuesta vacía de Gemini');
    return text;
  };
}

function withTimeout(generate: GenerateFn, req: GenerateRequest, timeoutMs: number): Promise<string> {
  const ctrl = new AbortController();
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      ctrl.abort();
      reject(new Error('Tiempo de espera agotado'));
    }, timeoutMs);
    generate(req, ctrl.signal).then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/**
 * HTTP 429 / RESOURCE_EXHAUSTED: quota or rate limit. A retry would only fail again and burn
 * another call of the small free-tier budget, so these are not retried.
 */
export function isQuotaError(err: unknown): boolean {
  const e = (err ?? {}) as { status?: unknown; code?: unknown; message?: unknown };
  if (Number(e.status) === 429 || Number(e.code) === 429) return true;
  return typeof e.message === 'string' && /RESOURCE_EXHAUSTED|"code"\s*:\s*429\b/.test(e.message);
}

function thinkingLevel(value: string | undefined): ThinkingLevelName | undefined {
  const name = value?.trim().toUpperCase();
  return name && THINKING_LEVELS.includes(name) ? (name as ThinkingLevelName) : undefined;
}

function positiveInt(value: string | undefined): number | undefined {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

export function createGeminiProvider(opts: GeminiOptions = {}): AiProvider {
  const model = opts.model ?? (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL);
  const dailyCap = opts.dailyCap ?? positiveInt(process.env.GEMINI_DAILY_CAP) ?? DEFAULT_DAILY_CAP;
  const thinking = opts.thinking ?? thinkingLevel(process.env.GEMINI_THINKING) ?? DEFAULT_THINKING;
  const generate = opts.generate ?? sdkGenerate(opts.apiKey ?? process.env.GEMINI_API_KEY);
  const counter = opts.counter ?? (opts.generate ? createDailyCounter() : sharedCounter);
  const now = opts.now ?? (() => new Date());

  function takeCall() {
    const day = toMadrid(now(), DEFAULT_TZ).date;
    if (counter.day !== day) {
      counter.day = day;
      counter.count = 0;
    }
    if (counter.count >= dailyCap) throw new Error('Tope diario de llamadas a Gemini alcanzado');
    counter.count++;
  }

  async function call(prompt: string, json: boolean, callOpts?: AiCallOptions & { image?: AiImage }): Promise<string> {
    const timeoutMs = callOpts?.timeoutMs ?? opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const req = {
      model: callOpts?.model || model,
      prompt,
      json,
      jsonSchema: callOpts?.jsonSchema,
      thinking,
      ...(callOpts?.image && { image: callOpts.image }),
      ...(callOpts?.video && { video: callOpts.video }),
    };
    takeCall();
    try {
      return await withTimeout(generate, req, timeoutMs);
    } catch (err) {
      if (isQuotaError(err)) throw err;
      takeCall(); // One retry, which also counts against the cap.
      return withTimeout(generate, req, timeoutMs);
    }
  }

  return {
    async generateJson<T>(prompt: string, schema: ZodType<T>, callOpts?: AiCallOptions): Promise<T> {
      const text = await call(prompt, true, callOpts);
      return schema.parse(JSON.parse(text));
    },
    generateText(prompt: string, callOpts?: AiCallOptions & { image?: AiImage }) {
      return call(prompt, false, callOpts);
    },
  };
}

// ---------- Vectores (búsqueda por significado) ----------

export const DEFAULT_EMBEDDING_MODEL = 'gemini-embedding-001';
export const EMBEDDING_DIMENSIONS = 768;

export type EmbedRequest = { model: string; texts: string[]; purpose: EmbedPurpose; dimensions: number };
/** One SDK call for the whole batch. Injectable so tests never touch the network. */
export type EmbedFn = (req: EmbedRequest, signal: AbortSignal) => Promise<number[][]>;

function sdkEmbed(apiKey: string | undefined): EmbedFn {
  let client: GoogleGenAI | undefined;
  return async ({ model, texts, purpose, dimensions }, signal) => {
    if (!apiKey) throw new Error('Falta GEMINI_API_KEY');
    client ??= new GoogleGenAI({ apiKey });
    const res = await client.models.embedContent({
      model,
      contents: texts,
      config: {
        abortSignal: signal,
        taskType: purpose === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT',
        outputDimensionality: dimensions,
      },
    });
    const vectors = (res.embeddings ?? []).map((e) => e.values ?? []);
    if (vectors.length !== texts.length || vectors.some((v) => v.length !== dimensions)) throw new Error('Respuesta de vectores no válida');
    return vectors;
  };
}

export type EmbedderOptions = Pick<GeminiOptions, 'apiKey' | 'timeoutMs' | 'dailyCap' | 'counter' | 'now'> & { model?: string; embed?: EmbedFn };

/**
 * Vectors with Gemini. Each batch is one call and counts against the same daily cap as the
 * rest (shared counter in production). No retry: the cron tries again in 30 minutes.
 */
export function createGeminiEmbedder(opts: EmbedderOptions = {}): Embedder {
  const model = opts.model ?? (process.env.GEMINI_EMBEDDING_MODEL || DEFAULT_EMBEDDING_MODEL);
  const dailyCap = opts.dailyCap ?? positiveInt(process.env.GEMINI_DAILY_CAP) ?? DEFAULT_DAILY_CAP;
  const embed = opts.embed ?? sdkEmbed(opts.apiKey ?? process.env.GEMINI_API_KEY);
  const counter = opts.counter ?? (opts.embed ? createDailyCounter() : sharedCounter);
  const now = opts.now ?? (() => new Date());
  return {
    model,
    dimensions: EMBEDDING_DIMENSIONS,
    async embed(texts, purpose) {
      if (texts.length === 0) return [];
      const day = toMadrid(now(), DEFAULT_TZ).date;
      if (counter.day !== day) {
        counter.day = day;
        counter.count = 0;
      }
      if (counter.count >= dailyCap) throw new Error('Tope diario de llamadas a Gemini alcanzado');
      counter.count++;
      const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
      const ctrl = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          embed({ model, texts, purpose, dimensions: EMBEDDING_DIMENSIONS }, ctrl.signal),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              ctrl.abort();
              reject(new Error('Tiempo de espera agotado'));
            }, timeoutMs);
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

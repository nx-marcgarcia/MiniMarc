import type { ZodType } from 'zod';

export type AiCallOptions = {
  timeoutMs?: number;
  /** JSON Schema the answer must match, for providers with a structured-output mode. */
  jsonSchema?: unknown;
};

/** An image sent with a prompt (base64, no data: prefix). */
export type AiImage = { mimeType: string; data: string };

/** The app's only door to an AI model. Implementations throw on timeout, quota or invalid output. */
export interface AiProvider {
  generateJson<T>(prompt: string, schema: ZodType<T>, opts?: AiCallOptions): Promise<T>;
  generateText(prompt: string, opts?: AiCallOptions & { image?: AiImage }): Promise<string>;
}

/** What a vector is for: an item to be found, or a search that looks for items. */
export type EmbedPurpose = 'document' | 'query';

/** Text → vectors (búsqueda por significado). One call for the whole batch. */
export interface Embedder {
  readonly model: string;
  readonly dimensions: number;
  embed(texts: string[], purpose: EmbedPurpose): Promise<number[][]>;
}

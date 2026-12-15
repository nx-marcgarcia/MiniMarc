import type { ZodType } from 'zod';

export type AiCallOptions = {
  timeoutMs?: number;
  /** JSON Schema the answer must match, for providers with a structured-output mode. */
  jsonSchema?: unknown;
  /** A video the model watches with the prompt (Vídeos). */
  video?: AiVideo;
  /** Another model for this call only (GEMINI_VIDEO_MODEL); absent = the app's. */
  model?: string;
};

/**
 * A video for the model: a public YouTube URL, or a file uploaded to Gemini's Files API
 * (`https://generativelanguage.googleapis.com/v1beta/files/…`, with its mime type).
 */
export type AiVideo = { fileUri: string; mimeType?: string };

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

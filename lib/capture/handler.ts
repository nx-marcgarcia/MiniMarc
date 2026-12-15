/**
 * `POST /api/capture` (app/api/capture/route.ts), testable: the token check and the pipeline
 * deps come in through `CaptureRouteDeps`. The response is lean because a Siri Shortcut reads
 * it and speaks `message`. Never logs the Authorization header or the text.
 */
import { ITEM_TYPES } from '@/lib/items/itemTypes';
import { z } from 'zod';
import { UserError } from '@/lib/actions/result';
import { extensionCors, extensionPreflight } from '@/lib/auth/extensionCors';
import type { VerifiedToken } from '@/lib/auth/tokens';
import { isWorkTokenName } from '@/lib/auth/workToken';
import { WRITES, type DataScope } from '@/lib/cache/tags';
import type { Item } from '@/lib/db/types';
import { captureText, EmptyCaptureError, type CaptureDeps, type CaptureResult } from './pipeline';
import { MAX_QUOTE, saveFragment } from './fragment';
import { saveTypedItem } from './typed';

export const MAX_CAPTURE_LENGTH = 2000;

export interface CaptureRouteDeps {
  verify(authHeader: string | null): Promise<VerifiedToken | null>;
  captureDeps(userId: string): Promise<CaptureDeps>;
  /** Expires the user's cached data (revalidateTag on the server) once a capture may have written. */
  invalidate(userId: string, scopes: readonly DataScope[]): void;
}

const bodySchema = z.object({
  /** Empty with `fragment`. */
  text: z.string().max(MAX_CAPTURE_LENGTH).default(''),
  area: z.literal('trabajo').optional(),
  origin: z.enum(['siri', 'extension']).default('siri'),
  /** A chosen type (the extension's chips): saved directly, without the AI. Absent = Auto. */
  type: z.enum(['tarea', 'idea', 'compra', 'regalo', 'libro']).optional(),
  /** With `type: 'libro'`: the book's author (optional). */
  author: z.string().max(200).optional(),
  /** «Guardar fragmento» (extension): the selected text of a page, saved as a note linked to it. Never through the AI. */
  fragment: z
    .object({
      quote: z.string().max(MAX_QUOTE),
      url: z.string().url().max(2000).refine((u) => /^https?:/i.test(u), 'Solo http(s)'),
      pageTitle: z.string().max(300).optional(),
      comment: z.string().max(MAX_CAPTURE_LENGTH).optional(),
    })
    .optional(),
});

// ---------- CORS (Task 15's Chrome extension) ----------

const METHODS = 'POST, OPTIONS';

export function captureOptions(req: Request): Response {
  return extensionPreflight(req, METHODS);
}

// ---------- POST ----------


function destination(item: Item): string {
  if (item.needsReview) return 'la Bandeja';
  if (item.type === 'tarea') return `Tareas · ${item.area === 'trabajo' ? 'Trabajo' : 'Personal'}`;
  return ITEM_TYPES[item.type].plural;
}

/** Por qué no se clasificó, dicho como se lo diría una persona (y como Siri lo lee). */
const AI_ERROR_TEXT: Record<string, string> = {
  no_credit: 'Gemini se ha quedado sin saldo',
  no_api_key: 'falta la clave de Gemini',
  model_not_found: 'ese modelo de Gemini ya no existe',
  quota: 'Gemini no acepta más peticiones por ahora',
  timeout: 'la IA ha tardado demasiado',
  invalid_output: 'la IA ha contestado algo que no entiendo',
};

/** "Guardado en Compras, Tareas · Personal y Calendar": short, for Siri to speak. */
export function captureMessage(res: CaptureResult): string {
  if (res.existingVideo) return 'Ya lo tenías en Vídeos';
  const places = [
    ...new Set([
      ...res.items.map(destination),
      ...(res.eventIds.length ? ['Calendar'] : []),
      ...(res.dates?.length ? ['Personas'] : []),
    ]),
  ];
  const list = places.length > 1 ? `${places.slice(0, -1).join(', ')} y ${places.at(-1)}` : (places[0] ?? 'la Bandeja');
  // Un fallo de la IA se cuenta aquí: si no, "Sin clasificar" parece una decisión y no una avería.
  const why = res.aiError ? `: ${AI_ERROR_TEXT[res.aiError] ?? 'la IA no ha respondido'}` : '';
  return `Guardado en ${list}${why}`;
}

/** A token whose name contains "trabajo" (any case) is a work token. */
export function isWorkToken(token: VerifiedToken): boolean {
  return isWorkTokenName(token.name);
}

export async function handleCapture(req: Request, deps: CaptureRouteDeps): Promise<Response> {
  const cors = extensionCors(req, METHODS);
  const reply = (status: number, body: unknown) => Response.json(body, { status, headers: cors });

  try {
    const owner = await deps.verify(req.headers.get('Authorization'));
    if (!owner) return reply(401, { message: 'No autorizado' });

    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return reply(400, { message: 'El cuerpo no es JSON válido' });
    }
    const parsed = bodySchema.safeParse(raw);
    if (!parsed.success) {
      const tooLong = parsed.error.issues.some((i) => i.code === 'too_big');
      return reply(400, {
        message: tooLong ? `El texto supera los ${MAX_CAPTURE_LENGTH} caracteres` : 'Petición no válida',
      });
    }
    const { text, origin, type, fragment } = parsed.data;
    // A work token ("Siri trabajo") always captures to Trabajo, whatever the body says, so a
    // misconfigured Shortcut can never send work text to the AI.
    const area = isWorkToken(owner) ? 'trabajo' : parsed.data.area;
    if (fragment) {
      if (!fragment.quote.trim()) return reply(400, { message: 'El fragmento está vacío' });
      const captureDeps = await deps.captureDeps(owner.userId);
      try {
        const saved = await saveFragment({ ...fragment, area }, captureDeps, origin);
        const { id, type: t, title, area: a, needsReview } = saved.item;
        return reply(200, {
          items: [{ id, type: t, title, area: a, needsReview }],
          eventIds: [],
          message: saved.relatedTo ? 'Fragmento guardado en Notas, junto a su enlace' : 'Fragmento guardado en Notas',
        });
      } finally {
        deps.invalidate(owner.userId, WRITES.capture);
      }
    }
    if (!text.trim()) return reply(400, { message: 'El texto está vacío' });

    const captureDeps = await deps.captureDeps(owner.userId);
    let result: CaptureResult;
    try {
      result = type
        ? { items: [await saveTypedItem(type, text, { area, author: parsed.data.author }, captureDeps, origin)], eventIds: [] }
        : await captureText({ text, area, origin }, captureDeps);
    } finally {
      // Every branch, even one that failed half-way: the app must show it at once.
      deps.invalidate(owner.userId, WRITES.capture);
    }
    return reply(200, {
      items: result.items.map(({ id, type, title, area, needsReview }) => ({ id, type, title, area, needsReview })),
      eventIds: result.eventIds,
      message: captureMessage(result),
    });
  } catch (err) {
    if (err instanceof EmptyCaptureError) return reply(400, { message: 'El texto está vacío' });
    if (err instanceof UserError) return reply(400, { message: err.message });
    console.error('capture failed:', err instanceof Error ? err.message : 'unknown error');
    return reply(500, { message: 'No se ha podido guardar. Inténtalo de nuevo.' });
  }
}

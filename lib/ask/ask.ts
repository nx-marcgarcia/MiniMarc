/**
 * «Pregúntale a mi cerebro» (bloque 5 v2): a question answered only from Marc's own items, with
 * the items it used. Context: up to CONTEXT_MAX items, by meaning (0017) and by text, never of
 * Trabajo nor in the papelera. One embedding call (when 0017 is there) and one generation call.
 * Nothing is stored.
 */
import { z } from 'zod';
import type { AiProvider } from '@/lib/ai/provider';
import type { Item } from '@/lib/db/types';
import { closedLabel, ITEM_TYPES, isItemType, isOpen } from '@/lib/items/itemTypes';
import { dataStrings } from '@/lib/search/memory';
import { normalizeSearch } from '@/lib/search/normalize';
import { parseQuery, type SearchSource } from '@/lib/search/query';
import { madridDateTime } from '@/lib/time';

export const QUESTION_MAX = 500;
export const CONTEXT_MAX = 20;
const NOTES_MAX = 400;
const WORDS_MAX = 6;

/** Words that say nothing about what is being looked for. */
const STOP = new Set(
  'que qué cual cuál cuales como cómo donde dónde cuando cuándo quien quién tengo tenia tenía tiene esta está estan están estaba hacer hago para porque sobre algo alguna alguno todo toda todos todas cosas cosa entre desde hasta pero esto esta este estos estas eso esos esas aquel mucho poco muy mas más menos ya aun aún sin con los las del una unos unas pendiente pendientes relacionado relacionada relacionados guardado guardé guarde había habia quería queria quiero hay'.split(' '),
);

/** The words of a question worth a text search: 4+ letters, not a stop word. */
export function questionWords(question: string): string[] {
  const words = normalizeSearch(question)
    .split(/[^a-z0-9ñ]+/)
    .filter((w) => w.length >= 4 && !STOP.has(w));
  return [...new Set(words)].slice(0, WORDS_MAX);
}

export type AskDeps = {
  search: SearchSource;
  /** Items by meaning (searchBySense, already without Trabajo nor papelera); absent before 0017. */
  bySense?: (question: string) => Promise<Item[]>;
  ai: Pick<AiProvider, 'generateJson'>;
  workProjectIds: () => Promise<Set<string>>;
  now: Date;
};

export type AskResult = { answer: string; found: boolean; sources: Item[] };

const answerSchema = z.object({
  answer: z.string().min(1),
  sources: z.array(z.string()).default([]),
  found: z.boolean(),
});

const ANSWER_JSON_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    sources: { type: 'array', items: { type: 'string' } },
    found: { type: 'boolean' },
  },
  required: ['answer', 'sources', 'found'],
};

/** Ranks text matches by how many of the question's words they contain. */
async function byText(search: SearchSource, words: string[]): Promise<Item[]> {
  const hits = new Map<string, { item: Item; n: number }>();
  for (const w of words) {
    for (const item of await search.items(parseQuery(w), { includeDeleted: false })) {
      const h = hits.get(item.id);
      if (h) h.n++;
      else hits.set(item.id, { item, n: 1 });
    }
  }
  return [...hits.values()].sort((a, b) => b.n - a.n || b.item.updatedAt.localeCompare(a.item.updatedAt)).map((h) => h.item);
}

/** One item as the model sees it: id, type, state, dates, title, notes and own fields. */
export function contextLine(item: Item): string {
  const type = isItemType(item.type) ? ITEM_TYPES[item.type].label : item.type;
  const state = closedLabel(item) ?? (isItemType(item.type) ? ITEM_TYPES[item.type].states.find((s) => s.id === item.status)?.label : null) ?? item.status;
  const due = item.dueAt ? `fecha ${madridDateTime(new Date(item.dueAt)).date}` : null;
  const deadline = typeof item.data.deadline === 'string' ? `límite ${item.data.deadline}` : null;
  const fields = dataStrings(item.data).filter((s) => !/^https?:\/\//.test(s) && s !== item.data.deadline).join(' · ');
  const parts = [
    `[${item.id}] ${type} · ${state}${isOpen(item) ? '' : ' (cerrado)'}`,
    [due, deadline, `creado ${item.createdAt.slice(0, 10)}`].filter(Boolean).join(', '),
    `Título: ${item.title}`,
    item.notes && `Notas: ${item.notes.slice(0, NOTES_MAX)}`,
    item.author && `Autor: ${item.author}`,
    item.link && `Enlace: ${item.linkTitle ?? item.link}`,
    fields && `Campos: ${fields.slice(0, NOTES_MAX)}`,
    item.photoText && `Texto de fotos: ${item.photoText.slice(0, NOTES_MAX)}`,
  ];
  return parts.filter(Boolean).join('\n');
}

export function askPrompt(question: string, items: Item[], today: string): string {
  return `Eres el «segundo cerebro» de Marc: respondes en español, breve y directo (como mucho 6 frases), SOLO con lo que dicen sus elementos guardados, que van abajo. Hoy es ${today}.

Reglas:
- No inventes nada que no esté en los elementos. No uses conocimiento general para completar.
- En "sources" pon los ids (lo que va entre corchetes) de los elementos que has usado, y solo esos.
- Si los elementos no responden a la pregunta, pon "found": false y dilo con claridad en "answer" («No encuentro nada sobre…»), sin rellenar.
- Si una cosa está cerrada (hecha, comprada, leída…), dilo.

Pregunta: ${question}

Elementos (${items.length}):
${items.map(contextLine).join('\n\n') || '(ninguno)'}`;
}

export async function askBrain(deps: AskDeps, rawQuestion: string): Promise<AskResult> {
  const question = rawQuestion.trim().slice(0, QUESTION_MAX);
  if (!question) throw new Error('Pregunta vacía');
  const [work, sense, text] = await Promise.all([
    deps.workProjectIds(),
    deps.bySense ? deps.bySense(question).catch(() => [] as Item[]) : Promise.resolve([] as Item[]),
    byText(deps.search, questionWords(question)),
  ]);
  const seen = new Set<string>();
  const context: Item[] = [];
  // Alternate meaning and text, so neither crowds the other out.
  for (let n = 0; context.length < CONTEXT_MAX && (n < sense.length || n < text.length); n++) {
    for (const item of [sense[n], text[n]]) {
      if (!item || seen.has(item.id) || item.deletedAt || item.area === 'trabajo' || (item.projectId && work.has(item.projectId))) continue;
      seen.add(item.id);
      if (context.length < CONTEXT_MAX) context.push(item);
    }
  }
  if (context.length === 0) {
    return { answer: 'No encuentro nada en tu cerebro sobre eso.', found: false, sources: [] };
  }
  const today = madridDateTime(deps.now).date;
  const out = await deps.ai.generateJson(askPrompt(question, context, today), answerSchema, { jsonSchema: ANSWER_JSON_SCHEMA, timeoutMs: 20_000 });
  const byId = new Map(context.map((i) => [i.id, i]));
  // Only ids that were in the context: the model cannot point anywhere else.
  const sources = [...new Set(out.sources)].map((id) => byId.get(id.replace(/^\[|\]$/g, ''))).filter((i): i is Item => i !== undefined);
  return { answer: out.answer.trim(), found: out.found, sources };
}

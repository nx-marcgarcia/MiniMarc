/**
 * A deterministic stand-in for Gemini's vectors: one dimension per known word family, so
 * "reforma" and "obra" land close and "cine" far. Counts its calls like the cap would.
 */
import type { Embedder } from '@/lib/ai/provider';
import { normalizeSearch } from '@/lib/search/normalize';

const FAMILIES = [
  ['reforma', 'obra', 'bano', 'azulejos', 'fontanero'],
  ['cine', 'pelicula', 'serie'],
  ['viaje', 'japon', 'vuelo', 'hotel'],
  ['blog', 'escribir', 'articulo'],
];

export function fakeEmbedder(): Embedder & { calls: { texts: string[]; purpose: string }[] } {
  const calls: { texts: string[]; purpose: string }[] = [];
  return {
    model: 'fake-embedding',
    dimensions: FAMILIES.length + 1,
    calls,
    async embed(texts, purpose) {
      calls.push({ texts, purpose });
      return texts.map((t) => {
        const words = normalizeSearch(t).split(/[^a-z0-9]+/);
        const v = FAMILIES.map((f) => words.filter((w) => f.includes(w)).length);
        return [...v, 0.05];
      });
    },
  };
}

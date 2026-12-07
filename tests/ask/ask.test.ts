import { beforeEach, describe, expect, it } from 'vitest';
import type { AiProvider } from '@/lib/ai/provider';
import { askBrain, askPrompt, CONTEXT_MAX, questionWords } from '@/lib/ask/ask';
import { createItemsRepo, type ItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { createMemorySearch } from '@/lib/search/memory';

let items: ItemsRepo;
let backend: ReturnType<typeof createMemoryBackend>;
let prompts: string[];

const NOW = new Date('2026-12-07T10:00:00Z');

/** Answers using every id in the prompt, plus one that was not there. */
function aiAnswering(found = true): Pick<AiProvider, 'generateJson'> {
  return {
    async generateJson(prompt, schema) {
      prompts.push(prompt);
      const ids = [...prompt.matchAll(/^\[([^\]]+)\]/gm)].map((m) => m[1]);
      return schema.parse({ answer: 'Tienes pendiente actualizar el CV.', sources: [...ids, 'inventado'], found });
    },
  };
}

beforeEach(() => {
  backend = createMemoryBackend({ now: () => NOW });
  items = createItemsRepo(backend, { now: () => NOW });
  prompts = [];
});

const deps = (ai = aiAnswering(), work = new Set<string>()) => ({ search: createMemorySearch(backend), ai, workProjectIds: async () => work, now: NOW });

describe('Pregúntale a mi cerebro', () => {
  it('saca las palabras útiles de la pregunta', () => {
    expect(questionWords('¿Qué tengo pendiente relacionado con buscar trabajo?')).toEqual(['buscar', 'trabajo']);
    expect(questionWords('¿Dónde guardé la receta de la paella?')).toEqual(['receta', 'paella']);
  });

  it('responde con los elementos que encuentra y solo cita ids del contexto', async () => {
    const cv = await items.createItem({ type: 'tarea', title: 'Actualizar el CV', area: 'personal' });
    await items.createItem({ type: 'idea', title: 'Huerto urbano' });
    const r = await askBrain(deps(), '¿Qué tengo del CV pendiente? cv actualizar');
    expect(r.answer).toBe('Tienes pendiente actualizar el CV.');
    expect(r.sources.map((i) => i.id)).toEqual([cv.id]);
    expect(prompts[0]).toContain('Título: Actualizar el CV');
    expect(prompts[0]).toContain('Hoy es 2026-12-07');
    expect(prompts[0]).not.toContain('Huerto');
  });

  it('nada de Trabajo ni de la papelera llega a la IA (ni por texto ni por significado)', async () => {
    await items.createItem({ type: 'tarea', title: 'Informe del cliente', area: 'trabajo' });
    await items.createItem({ type: 'nota', title: 'Acta del cliente', projectId: 'pw' });
    const borrada = await items.createItem({ type: 'nota', title: 'Cliente antiguo' });
    await items.softDeleteItem(borrada.id);
    const personal = await items.createItem({ type: 'nota', title: 'Regalo para el cliente del bar' });
    const all = await items.listItems();
    const r = await askBrain({ ...deps(aiAnswering(), new Set(['pw'])), bySense: async () => all }, '¿Qué hay del cliente?');
    expect(prompts[0]).not.toMatch(/Informe|Acta|antiguo/);
    expect(r.sources.map((i) => i.id)).toEqual([personal.id]);
  });

  it('sin nada que encaje no llama a la IA y lo dice', async () => {
    const r = await askBrain(deps(), '¿Qué pasó con el velero?');
    expect(r).toEqual({ answer: 'No encuentro nada en tu cerebro sobre eso.', found: false, sources: [] });
    expect(prompts).toHaveLength(0);
  });

  it(`como mucho ${CONTEXT_MAX} elementos de contexto`, async () => {
    for (let n = 0; n < 30; n++) await items.createItem({ type: 'nota', title: `Receta ${n}` });
    await askBrain(deps(), 'recetas receta');
    expect([...prompts[0].matchAll(/^\[/gm)]).toHaveLength(CONTEXT_MAX);
  });

  it('el prompt pide no inventar y decir cuando no encuentra', () => {
    const p = askPrompt('x', [], '2026-12-07');
    expect(p).toContain('No inventes');
    expect(p).toContain('"found": false');
  });
});

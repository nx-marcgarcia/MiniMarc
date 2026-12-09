import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import type { AiProvider } from '@/lib/ai/provider';
import { captureText, type CaptureDeps } from '@/lib/capture/pipeline';
import { createItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { createPeopleRepo } from '@/lib/db/people';

const NOW = new Date('2026-12-09T09:00:00.000Z');

function setup(items: Record<string, unknown>[]) {
  const prompts: string[] = [];
  const ai: AiProvider = {
    async generateJson<T>(prompt: string, schema: ZodType<T>) {
      prompts.push(prompt);
      return schema.parse({ items });
    },
    async generateText() {
      throw new Error('not used');
    },
  };
  const db = createMemoryBackend({ now: () => NOW });
  const deps: CaptureDeps = {
    ai,
    items: createItemsRepo(db, { now: () => NOW }),
    people: createPeopleRepo(db),
    calendar: async () => {
      throw new Error('no calendar');
    },
    now: NOW,
    tz: 'Europe/Madrid',
  };
  return { deps, prompts, db };
}

describe('la captura propone los tipos nuevos', () => {
  it('candidatura con empresa y puesto, sin fecha ni área de Trabajo', async () => {
    const { deps, prompts } = setup([{ kind: 'candidatura', title: 'Backend en Acme', company: 'Acme', role: 'Backend', date: '2026-12-01', confidence: 0.9 }]);
    const res = await captureText({ text: 'me he apuntado a backend en Acme', origin: 'web' }, deps);
    expect(res.items[0]).toMatchObject({ type: 'candidatura', area: null, dueAt: null, needsReview: false, data: { company: 'Acme', role: 'Backend' } });
    expect(prompts[0]).toContain('- candidatura:');
  });

  it('lugar con tipo, ciudad y quién lo recomendó, sin crear una persona', async () => {
    const { deps, db } = setup([{ kind: 'lugar', title: 'Japonés de Ruzafa', category: 'Restaurante', city: 'Valencia', personName: 'Ainhoa', confidence: 0.9 }]);
    const res = await captureText({ text: 'el japonés de Ruzafa que me dijo Ainhoa', origin: 'web' }, deps);
    expect(res.items[0]).toMatchObject({ type: 'lugar', personId: null, data: { category: 'Restaurante', city: 'Valencia', recommendedBy: 'Ainhoa' } });
    expect(db.tables.people).toHaveLength(0);
  });

  it('documento: la fecha es cuándo vence, aunque haya pasado, y no es fecha de tarea', async () => {
    const { deps } = setup([{ kind: 'documento', title: 'Seguro del coche', date: '2027-03-01', confidence: 0.9 }]);
    const res = await captureText({ text: 'seguro del coche, vence el 1 de marzo', origin: 'web' }, deps);
    expect(res.items[0]).toMatchObject({ type: 'documento', dueAt: null, data: { expiresOn: '2027-03-01' } });
  });

  it('decisión con sus notas', async () => {
    const { deps } = setup([{ kind: 'decision', title: 'Quedarme con Movistar', notes: 'Más barato que Digi con fibra', confidence: 0.85 }]);
    const res = await captureText({ text: 'He decidido quedarme con Movistar porque es más barato', origin: 'web' }, deps);
    expect(res.items[0]).toMatchObject({ type: 'decision', status: 'por_decidir', notes: 'Más barato que Digi con fibra' });
  });
});

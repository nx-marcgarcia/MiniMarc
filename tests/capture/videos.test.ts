import { describe, expect, it } from 'vitest';
import type { AiProvider } from '@/lib/ai/provider';
import { captureMessage } from '@/lib/capture/handler';
import { captureText, type CaptureDeps } from '@/lib/capture/pipeline';
import { createItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { createPeopleRepo } from '@/lib/db/people';

const NOW = new Date('2026-12-14T10:00:00.000Z');

function setup() {
  const ai: AiProvider = {
    async generateJson() {
      throw new Error('la IA no se usa para un reel');
    },
    async generateText() {
      throw new Error('no');
    },
  };
  const db = createMemoryBackend({ now: () => NOW });
  const deps: CaptureDeps = {
    ai,
    items: createItemsRepo(db, { now: () => NOW }),
    people: createPeopleRepo(db),
    preview: async () => {
      throw new Error('un reel no pide vista previa');
    },
    calendar: async () => {
      throw new Error('no calendar');
    },
    now: NOW,
    tz: 'Europe/Madrid',
  };
  return deps;
}

describe('la captura con un reel o un Short', () => {
  it('guarda un vídeo sin llamar a la IA y lo dice', async () => {
    const deps = setup();
    const res = await captureText({ text: 'https://www.instagram.com/reel/X1/?igsh=2', origin: 'siri' }, deps);
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({ type: 'video', link: 'https://www.instagram.com/reel/X1/', sourceText: 'https://www.instagram.com/reel/X1/?igsh=2' });
    expect(captureMessage(res)).toBe('Guardado en Vídeos');
  });

  it('si ya lo tenía, lo dice y no crea otro', async () => {
    const deps = setup();
    await captureText({ text: 'https://youtube.com/shorts/abc', origin: 'siri' }, { ...deps, now: new Date(NOW.getTime() - 3_600_000) });
    const res = await captureText({ text: 'https://youtube.com/shorts/abc?si=9', origin: 'siri' }, deps);
    expect(res.existingVideo).toBe(true);
    expect(captureMessage(res)).toBe('Ya lo tenías en Vídeos');
    expect(await deps.items.listItems({ type: 'video' })).toHaveLength(1);
  });

  it('con Trabajo no es un vídeo: tarea de Trabajo, como siempre', async () => {
    const res = await captureText({ text: 'https://www.instagram.com/reel/X1/', origin: 'siri', area: 'trabajo' }, setup());
    expect(res.items[0]).toMatchObject({ type: 'tarea', area: 'trabajo' });
  });

  it('un vídeo normal de YouTube sigue siendo un enlace', async () => {
    const deps = setup();
    const res = await captureText({ text: 'https://youtu.be/abc', origin: 'siri' }, { ...deps, preview: async () => null });
    expect(res.items[0]).toMatchObject({ type: 'enlace', data: { kind: 'video' } });
  });
});

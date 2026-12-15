import { describe, expect, it } from 'vitest';
import type { AiProvider } from '@/lib/ai/provider';
import { analyzeVideo, parseAnalysis, VIDEO_TIMEOUT_MS, videoPrompt } from '@/lib/videos/analyze';
import { VIDEO_CATEGORIES } from '@/lib/videos/url';

const base = {
  title: 'Bowl proteico de pollo',
  category: 'Fit',
  tags: ['pollo'],
  summary: 'Pollo a la airfryer con arroz.',
  isRecipe: true,
  ingredients: ['200 g de pechuga'],
  steps: ['Cortar el pollo'],
  transcript: 'Hoy hacemos…',
};

describe('parseAnalysis', () => {
  it('una categoría fuera de la lista cae en Otros', () => {
    expect(parseAnalysis({ ...base, category: 'Postres' }, VIDEO_CATEGORIES).category).toBe('Otros');
    expect(parseAnalysis({ ...base, category: 'fit' }, VIDEO_CATEGORIES).category).toBe('Fit');
  });

  it('un reel sin voz (transcripción vacía) es válido', () => {
    expect(parseAnalysis({ ...base, transcript: '' }, VIDEO_CATEGORIES).transcript).toBe('');
  });

  it('lo que no es receta no lleva ingredientes', () => {
    expect(parseAnalysis({ ...base, isRecipe: false }, VIDEO_CATEGORIES).ingredients).toEqual([]);
  });

  it('tags sin # y en minúsculas, sin repetir, máximo 8', () => {
    const tags = parseAnalysis({ ...base, tags: ['#Pollo', 'airfryer', 'pollo', 'a', 'b', 'c', 'd', 'e', 'f', 'g'] }, VIDEO_CATEGORIES).tags;
    expect(tags.slice(0, 2)).toEqual(['pollo', 'airfryer']);
    expect(tags).toHaveLength(8);
  });

  it('título recortado a 200 y nunca vacío', () => {
    expect(parseAnalysis({ ...base, title: 'x'.repeat(300) }, VIDEO_CATEGORIES).title).toHaveLength(200);
    expect(parseAnalysis({ ...base, title: '  ' }, VIDEO_CATEGORIES).title).toBe('Vídeo');
  });

  it('lanza si falta el resumen', () => {
    expect(() => parseAnalysis({ ...base, summary: undefined }, VIDEO_CATEGORIES)).toThrow();
  });
});

describe('videoPrompt', () => {
  it('lleva la descripción, las categorías, el español y el texto en pantalla', () => {
    const p = videoPrompt({ caption: 'Receta fácil #fit', categories: VIDEO_CATEGORIES, tags: ['airfryer'] });
    expect(p).toContain('Receta fácil #fit');
    for (const c of VIDEO_CATEGORIES) expect(p).toContain(c);
    expect(p).toContain('airfryer');
    expect(p).toMatch(/en español/i);
    expect(p).toMatch(/texto en pantalla/i);
  });
});

describe('analyzeVideo', () => {
  it('una llamada con el vídeo, el esquema y un tiempo largo', async () => {
    const calls: unknown[] = [];
    const ai: AiProvider = {
      async generateJson(prompt, schema, opts) {
        calls.push(opts);
        return schema.parse(base);
      },
      generateText: async () => '',
    };
    const out = await analyzeVideo(ai, { fileUri: 'u' }, { caption: null, categories: VIDEO_CATEGORIES, tags: [] });
    expect(out.title).toBe('Bowl proteico de pollo');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ video: { fileUri: 'u' }, timeoutMs: VIDEO_TIMEOUT_MS });
    expect((calls[0] as { jsonSchema?: unknown }).jsonSchema).toBeTruthy();
  });
});

import { describe, expect, it } from 'vitest';
import type { Item } from '@/lib/db/types';
import { categoriesIn, embedUrl, filterVideos, tagsIn, type VideoFilter } from '@/lib/videos/view';

const v = (id: string, created: string, data: Record<string, unknown>, over: Partial<Item> = {}) =>
  ({ id, type: 'video', title: id, tags: [], createdAt: created, updatedAt: created, archived: false, deletedAt: null, link: null, data, ...over }) as Item;

const ALL: VideoFilter = { category: null, source: null, tag: null, query: '' };

const items = [
  v('bowl', '2026-12-10', { source: 'instagram', category: 'Fit', ingredients: ['200 g de pechuga de pollo'] }, { tags: ['airfryer'] }),
  v('faros', '2026-12-12', { source: 'youtube', category: 'Coche', summary: 'Limpiar los faros con pasta de dientes' }),
  v('caldo', '2026-12-11', { source: 'youtube', category: 'Recetas', transcript: 'Un caldo de POLLO con jengibre' }, { tags: ['sopa'] }),
  v('viejo', '2026-12-01', { source: 'youtube', category: 'Otros' }, { archived: true }),
];

describe('filterVideos', () => {
  it('lo más nuevo primero, sin archivados', () => {
    expect(filterVideos(items, ALL).map((i) => i.id)).toEqual(['faros', 'caldo', 'bowl']);
  });

  it('por categoría, fuente y tag', () => {
    expect(filterVideos(items, { ...ALL, category: 'Fit' }).map((i) => i.id)).toEqual(['bowl']);
    expect(filterVideos(items, { ...ALL, source: 'youtube' }).map((i) => i.id)).toEqual(['faros', 'caldo']);
    expect(filterVideos(items, { ...ALL, tag: 'sopa' }).map((i) => i.id)).toEqual(['caldo']);
  });

  it('«pollo» encuentra uno por un ingrediente y otro por la transcripción; sin acentos ni mayúsculas', () => {
    expect(filterVideos(items, { ...ALL, query: 'pollo' }).map((i) => i.id)).toEqual(['caldo', 'bowl']);
    expect(filterVideos(items, { ...ALL, query: 'PASTA dientes' }).map((i) => i.id)).toEqual(['faros']);
    expect(filterVideos(items, { ...ALL, query: 'jéngibre' }).map((i) => i.id)).toEqual(['caldo']);
  });
});

describe('categoriesIn y tagsIn', () => {
  it('cuentan lo que hay, en el orden de la lista', () => {
    expect(categoriesIn(items, ['Recetas', 'Fit', 'Trucos de cocina', 'Coche', 'Otros'])).toEqual([
      { value: 'Recetas', count: 1 },
      { value: 'Fit', count: 1 },
      { value: 'Coche', count: 1 },
    ]);
    expect(tagsIn(items)).toEqual(['airfryer', 'sopa']);
  });
});

describe('embedUrl', () => {
  it('YouTube (también un vídeo normal movido a mano) e Instagram', () => {
    expect(embedUrl('https://www.youtube.com/shorts/abc')).toBe('https://www.youtube-nocookie.com/embed/abc');
    expect(embedUrl('https://www.youtube.com/watch?v=xyz')).toBe('https://www.youtube-nocookie.com/embed/xyz');
    expect(embedUrl('https://www.instagram.com/reel/X1/')).toBe('https://www.instagram.com/reel/X1/embed/');
    expect(embedUrl('https://example.com')).toBeNull();
  });
});

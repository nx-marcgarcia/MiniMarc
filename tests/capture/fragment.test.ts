import { describe, expect, it } from 'vitest';
import type { AiProvider } from '@/lib/ai/provider';
import { handleCapture, type CaptureRouteDeps } from '@/lib/capture/handler';
import { fragmentNotes, fragmentTitle, samePage, saveFragment } from '@/lib/capture/fragment';
import { createItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { createPeopleRepo } from '@/lib/db/people';
import { createRelationsRepo } from '@/lib/db/relations';

const URL_A = 'https://blog.example.com/articulo/';

describe('fragmentos: piezas', () => {
  it('samePage ignora el #ancla, la barra final y las mayúsculas del dominio', () => {
    expect(samePage('https://Blog.example.com/articulo#parte-2', URL_A)).toBe(true);
    expect(samePage('https://blog.example.com/otro', URL_A)).toBe(false);
    expect(samePage('https://blog.example.com/a?x=1', 'https://blog.example.com/a?x=2')).toBe(false);
  });

  it('el título es el principio de la cita entre comillas, cortado por palabra', () => {
    expect(fragmentTitle('  Lo  que importa\nes la constancia ')).toBe('«Lo que importa es la constancia»');
    const long = fragmentTitle('palabra '.repeat(30));
    expect(long.length).toBeLessThanOrEqual(84);
    expect(long.endsWith('palabra…»')).toBe(true);
  });

  it('las notas: la cita en markdown, el comentario y la fuente', () => {
    expect(fragmentNotes({ quote: 'Uno\nDos', url: URL_A, pageTitle: 'Artículo', comment: 'Para el blog' })).toBe(
      `> Uno\n> Dos\n\nPara el blog\n\nDe «Artículo»: ${URL_A}`,
    );
    expect(fragmentNotes({ quote: 'Uno', url: URL_A })).toBe(`> Uno\n\n${URL_A}`);
  });
});

describe('saveFragment', () => {
  it('guarda una nota con el enlace y la relaciona con el enlace ya guardado de esa página', async () => {
    const db = createMemoryBackend();
    const items = createItemsRepo(db);
    const relations = createRelationsRepo(db);
    const page = await items.createItem({ type: 'enlace', title: 'Artículo', link: URL_A });
    const r = await saveFragment({ quote: 'La cita', url: 'https://blog.example.com/articulo#x', pageTitle: 'Artículo' }, { items, relations }, 'extension');
    expect(r.item).toMatchObject({ type: 'nota', title: '«La cita»', link: 'https://blog.example.com/articulo#x', origin: 'extension', area: null });
    expect(r.relatedTo?.id).toBe(page.id);
    expect(await relations.relatedIds(r.item.id)).toEqual([page.id]);
  });

  it('sin enlace guardado, o sin la migración 0015, la nota se guarda igual', async () => {
    const db = createMemoryBackend();
    const items = createItemsRepo(db);
    await items.createItem({ type: 'enlace', title: 'Artículo', link: URL_A });
    const broken = { ...createRelationsRepo(db), relate: async () => Promise.reject(new Error('Could not find the table')) };
    const r = await saveFragment({ quote: 'Cita', url: URL_A }, { items, relations: broken }, 'extension');
    expect(r.relatedTo).toBeNull();
    expect((await items.listItems({ type: 'nota' })).map((i) => i.id)).toEqual([r.item.id]);
  });
});

describe('POST /api/capture con fragment', () => {
  const noAi: AiProvider = {
    async generateJson() {
      throw new Error('la IA no se usa');
    },
    async generateText() {
      throw new Error('la IA no se usa');
    },
  };

  function setup(tokenName = 'Extensión') {
    const db = createMemoryBackend();
    const deps: CaptureRouteDeps = {
      invalidate: () => {},
      async verify(h) {
        return h === 'Bearer ap_valid' ? { userId: 'user-marc', tokenId: 't1', name: tokenName } : null;
      },
      async captureDeps() {
        return {
          ai: noAi,
          items: createItemsRepo(db),
          people: createPeopleRepo(db),
          relations: createRelationsRepo(db),
          calendar: async () => {
            throw new Error('sin calendario');
          },
          now: new Date('2026-12-07T10:00:00Z'),
        };
      },
    };
    return { db, deps };
  }

  const post = (body: unknown) =>
    new Request('https://app/api/capture', {
      method: 'POST',
      headers: { Authorization: 'Bearer ap_valid', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('guarda el fragmento sin IA y lo dice', async () => {
    const { db, deps } = setup();
    const res = await handleCapture(post({ origin: 'extension', fragment: { quote: 'La cita', url: URL_A, comment: 'Ojo' } }), deps);
    expect(res.status).toBe(200);
    expect((await res.json()).message).toBe('Fragmento guardado en Notas');
    expect(db.tables.items).toHaveLength(1);
    expect(db.tables.items[0]).toMatchObject({ type: 'nota', title: '«La cita»' });
  });

  it('con un token de Trabajo el fragmento va a Trabajo', async () => {
    const { db, deps } = setup('Extensión trabajo');
    await handleCapture(post({ origin: 'extension', fragment: { quote: 'Cita', url: URL_A } }), deps);
    expect(db.tables.items[0].area).toBe('trabajo');
  });

  it('rechaza un fragmento vacío o una URL que no es http(s)', async () => {
    const { deps } = setup();
    expect((await handleCapture(post({ fragment: { quote: '  ', url: URL_A } }), deps)).status).toBe(400);
    expect((await handleCapture(post({ fragment: { quote: 'Cita', url: 'javascript:alert(1)' } }), deps)).status).toBe(400);
  });
});

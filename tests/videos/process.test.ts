import { describe, expect, it } from 'vitest';
import { failVideo, processVideo } from '@/lib/videos/process';
import { saveVideo } from '@/lib/videos/save';
import { parseVideoUrl } from '@/lib/videos/url';
import { processSetup } from './fakes';

const short = parseVideoUrl('https://www.youtube.com/shorts/abc')!;
const reel = parseVideoUrl('https://www.instagram.com/reel/X1/')!;

describe('processVideo', () => {
  it('YouTube: analiza la URL, guarda portada, resumen y tags, y avisa', async () => {
    const s = processSetup();
    const { item } = await saveVideo(s.items, short, { origin: 'web' });
    expect(await processVideo(s.deps, item.id)).toBe('listo');
    const [done] = await s.items.listItems({ type: 'video' });
    expect(done).toMatchObject({
      title: 'Bowl proteico de pollo',
      tags: ['pollo', 'airfryer'],
      data: {
        source: 'youtube',
        processing: 'listo',
        attempts: 1,
        category: 'Fit',
        author: 'FitCocina',
        caption: 'Bowl FIT en 10 min',
        summary: 'Pollo a la airfryer 12 min a 200 °C con arroz.',
        isRecipe: true,
        ingredients: ['200 g de pechuga'],
        steps: ['Cortar el pollo', 'Airfryer 12 min'],
        processedAt: '2026-12-14T10:00:00.000Z',
      },
    });
    expect(s.aiCalls[0]).toMatchObject({ video: { fileUri: 'https://www.youtube.com/watch?v=abc' } });
    expect(s.covers).toEqual([item.id]);
    expect(s.notices).toEqual([expect.objectContaining({ kind: 'done' })]);
  });

  it('si la IA falla: error con el enlace intacto, un intento, aviso y sin detalle técnico', async () => {
    const s = processSetup({ fail: Object.assign(new Error('RESOURCE_EXHAUSTED'), { status: 429 }) });
    const { item } = await saveVideo(s.items, short, { origin: 'web' });
    expect(await processVideo(s.deps, item.id)).toBe('error');
    const [failed] = await s.items.listItems({ type: 'video' });
    expect(failed.link).toBe('https://www.youtube.com/shorts/abc');
    expect(failed.data).toMatchObject({ processing: 'error', attempts: 1, processingError: 'Gemini no acepta más peticiones por ahora' });
    expect(s.notices).toEqual([expect.objectContaining({ kind: 'failed' })]);
  });

  it('Instagram: lo manda a GitHub y sigue pendiente', async () => {
    const s = processSetup();
    const { item } = await saveVideo(s.items, reel, { origin: 'web' });
    expect(await processVideo(s.deps, item.id)).toBe('enviado');
    const [sent] = await s.items.listItems({ type: 'video' });
    expect(sent.data).toMatchObject({ source: 'instagram', processing: 'pendiente', attempts: 1 });
    expect(s.dispatched).toEqual([item.id]);
    expect(s.aiCalls).toHaveLength(0);
  });

  it('sin GitHub configurado, Instagram queda en error', async () => {
    const s = processSetup();
    s.deps.dispatch = async () => {
      throw new Error('Falta GITHUB_DISPATCH_TOKEN');
    };
    const { item } = await saveVideo(s.items, reel, { origin: 'web' });
    expect(await processVideo(s.deps, item.id)).toBe('error');
  });

  it('no toca uno de Trabajo, uno ya listo, uno borrado ni otro tipo', async () => {
    const s = processSetup();
    const work = await s.items.createItem({ type: 'video', title: 'x', link: short.url, area: 'trabajo' });
    const ready = await s.items.createItem({ type: 'video', title: 'y', link: short.url, data: { processing: 'listo' } });
    const gone = await s.items.createItem({ type: 'video', title: 'z', link: short.url });
    await s.items.softDeleteItem(gone.id);
    const task = await s.items.createItem({ type: 'tarea', title: 't', area: 'personal' });
    for (const id of [work.id, ready.id, gone.id, task.id, 'nope']) expect(await processVideo(s.deps, id)).toBe('omitido');
    expect(s.aiCalls).toHaveLength(0);
  });

  it('un vídeo movido a mano desde Enlaces (YouTube normal, sin source) se procesa', async () => {
    const s = processSetup();
    const moved = await s.items.createItem({ type: 'video', title: 'Charla', link: 'https://www.youtube.com/watch?v=xyz' });
    expect(await processVideo(s.deps, moved.id)).toBe('listo');
    const [done] = await s.items.listItems({ type: 'video' });
    expect(done.title).toBe('Charla'); // un título puesto a mano se respeta
    expect(done.data.source).toBe('youtube');
  });

  it('un enlace que no es de vídeo queda en error, sin IA', async () => {
    const s = processSetup();
    const odd = await s.items.createItem({ type: 'video', title: 'Raro', link: 'https://example.com/v' });
    expect(await processVideo(s.deps, odd.id)).toBe('error');
    const [failed] = await s.items.listItems({ type: 'video' });
    expect(failed.data.processingError).toBe('Este enlace no es de Instagram ni de YouTube');
    expect(s.aiCalls).toHaveLength(0);
  });

  it('una categoría que ya no existe se queda en Otros', async () => {
    const s = processSetup({ analysis: { category: 'Postres' } });
    const { item } = await saveVideo(s.items, short, { origin: 'web' });
    await processVideo(s.deps, item.id);
    const [done] = await s.items.listItems({ type: 'video' });
    expect(done.data.category).toBe('Otros');
  });
});

describe('failVideo', () => {
  it('un aviso que falla no rompe nada', async () => {
    const s = processSetup();
    s.deps.notify = async () => {
      throw new Error('telegram caído');
    };
    const { item } = await saveVideo(s.items, short, { origin: 'web' });
    await expect(failVideo(s.deps, item, 'x')).resolves.toMatchObject({ data: { processing: 'error', processingError: 'x' } });
  });
});

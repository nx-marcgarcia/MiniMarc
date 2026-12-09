import { describe, expect, it } from 'vitest';
import { editPatchFromForm } from '@/lib/actions/forms';
import { parseNewItem } from '@/lib/actions/items';
import { createItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { createPeopleRepo } from '@/lib/db/people';
import { createResurfacingRepo } from '@/lib/db/resurfacing';
import { actOnEvent, type ActDeps } from '@/lib/resurfacing/actions';
import { findCandidates } from '@/lib/resurfacing/candidates';
import { madridToUtc } from '@/lib/time';
import { byExpiry, rowParts, sectionsByState } from '@/lib/tiposNuevos';
import { makeItem } from './screens/setup';

const NOW = madridToUtc('2026-12-09', '11:00');
const day = (d: string) => d;
const item = (type: string, status: string, data: Record<string, unknown> = {}, over: Record<string, unknown> = {}) =>
  makeItem({ id: `${type}-${status}-${JSON.stringify(data).length}`, type: type as never, title: `${type} ${status}`, status, area: null, data, ...over });

function deps(): ActDeps {
  const backend = createMemoryBackend({ now: () => NOW });
  return { items: createItemsRepo(backend, { now: () => NOW }), people: createPeopleRepo(backend), resurfacing: createResurfacingRepo(backend, { now: () => NOW }), now: () => NOW, tz: 'Europe/Madrid' };
}

describe('documentos', () => {
  it('el formulario guarda tipo, número, emisor y vencimiento', () => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ type: 'documento', title: 'Seguro del coche', kind: 'seguro', issuer: 'Mapfre', expiresOn: '2027-01-05', reference: 'P-123' })) fd.set(k, v);
    expect(parseNewItem(fd)).toMatchObject({ type: 'documento', data: { kind: 'seguro', issuer: 'Mapfre', expiresOn: '2027-01-05', reference: 'P-123' } });
  });

  it('avisa un mes antes y hasta una semana después; lo que vence antes va primero', () => {
    const soon = item('documento', 'vigente', { expiresOn: '2026-12-20', issuer: 'Mapfre' });
    const far = item('documento', 'vigente', { expiresOn: '2027-06-01' });
    const past = item('documento', 'vigente', { expiresOn: '2026-11-01' });
    const cs = findCandidates({ now: NOW, tz: 'Europe/Madrid', items: [soon, far, past], upcoming: [], sent: [] });
    expect(cs.map((c) => [c.kind, c.itemId, c.detail])).toEqual([['vencimiento', soon.id, 'Vence en 11 días (Mapfre). ¿Lo renuevas?']]);
    expect([far, soon].sort(byExpiry).map((i) => i.id)).toEqual([soon.id, far.id]);
    expect(rowParts(soon, '2026-12-09', day)).toEqual(['Mapfre', 'Vence 2026-12-20']);
  });

  it('«Hecho» en el aviso es «renovado»: vence un año más tarde', async () => {
    const d = deps();
    const doc = await d.items.createItem({ type: 'documento', title: 'Seguro', data: { expiresOn: '2026-12-20' } });
    const e = await d.resurfacing.record({ itemId: doc.id, subject: `item:${doc.id}`, kind: 'vencimiento', channel: 'web' });
    expect((await actOnEvent(d, e.id, 'hecho')).message).toBe('Renovado: vence el 20/12/2027');
    expect((await d.items.listItems())[0]).toMatchObject({ status: 'vigente', data: { expiresOn: '2027-12-20' } });
  });
});

describe('decisiones', () => {
  it('al marcarla «Tomada» se apunta el día, y el de revisarla avisa', () => {
    const d = item('decision', 'por_decidir', { reason: 'Más barato' });
    const fd = new FormData();
    fd.set('title', d.title);
    fd.set('status', 'tomada');
    const patch = editPatchFromForm(fd, { type: 'decision', area: 'personal', item: d });
    expect(patch.ok && typeof patch.value.data?.decidedOn).toBe('string');
    const review = item('decision', 'tomada', { reason: 'Más barato', reviewOn: '2026-12-01' });
    const cs = findCandidates({ now: NOW, tz: 'Europe/Madrid', items: [review, item('decision', 'por_decidir', { reviewOn: '2026-12-01' })], upcoming: [], sent: [] });
    expect(cs.map((c) => [c.kind, c.detail])).toEqual([['decision', 'Toca revisarla. Decidiste: «Más barato». ¿Sigue valiendo?']]);
  });

  it('«Hecho» en el aviso es «revisada»: deja de tener fecha de revisión', async () => {
    const d = deps();
    const dec = await d.items.createItem({ type: 'decision', title: 'Cambiar de banco', status: 'tomada', data: { reviewOn: '2026-12-01', reason: 'Comisiones' } });
    const e = await d.resurfacing.record({ itemId: dec.id, subject: `item:${dec.id}`, kind: 'decision', channel: 'web' });
    expect((await actOnEvent(d, e.id, 'hecho')).message).toBe('Revisada ✓');
    expect((await d.items.listItems())[0]).toMatchObject({ status: 'tomada', data: { reason: 'Comisiones' } });
    expect((await d.items.listItems())[0].data.reviewOn).toBeUndefined();
  });
});

describe('lugares', () => {
  it('la fila dice tipo, ciudad, estrellas y quién lo recomendó; las visitadas siguen en su sección', () => {
    const l = item('lugar', 'visitado', { category: 'Restaurante', city: 'Valencia', rating: 4, recommendedBy: 'Ainhoa' });
    expect(rowParts(l, '2026-12-09', day)).toEqual(['Restaurante', 'Valencia', '★★★★', 'de Ainhoa']);
    const p = item('lugar', 'por_ir', {}, { id: 'otro' });
    expect(sectionsByState('lugar', [l, p], () => 0).map((s) => s.header)).toEqual(['Por ir', 'Visitado']);
  });
});

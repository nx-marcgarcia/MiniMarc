import { describe, expect, it } from 'vitest';
import { editPatchFromForm } from '@/lib/actions/forms';
import { parseNewItem } from '@/lib/actions/items';
import { candidaturaSubtitle, FOLLOW_UP_DAYS, followUpDate, followUpDue, groupCandidaturas, withAppliedOn } from '@/lib/candidaturas';
import { createItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { createPeopleRepo } from '@/lib/db/people';
import { createResurfacingRepo } from '@/lib/db/resurfacing';
import { parseItemData } from '@/lib/items/itemTypes';
import { actOnEvent, type ActDeps } from '@/lib/resurfacing/actions';
import { findCandidates } from '@/lib/resurfacing/candidates';
import { madridToUtc } from '@/lib/time';
import { makeItem } from './screens/setup';

const cand = (id: string, status: string, data: Record<string, unknown> = {}, over: Record<string, unknown> = {}) =>
  makeItem({ id, type: 'candidatura', title: `Candidatura ${id}`, status, area: null, data, ...over });

describe('candidaturas: registro y formulario', () => {
  it('el registro valida sus campos y rechaza fechas malas', () => {
    expect(parseItemData('candidatura', { company: 'Acme', role: 'Dev', appliedOn: '2026-12-01' })).toMatchObject({ company: 'Acme' });
    expect(() => parseItemData('candidatura', { appliedOn: '1 de diciembre' })).toThrow();
  });

  it('el formulario nuevo guarda empresa y puesto, sin área', () => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ type: 'candidatura', title: 'Backend en Acme', company: 'Acme', role: 'Backend', followUpOn: '2026-12-20' })) fd.set(k, v);
    expect(parseNewItem(fd)).toMatchObject({ type: 'candidatura', area: null, data: { company: 'Acme', role: 'Backend', followUpOn: '2026-12-20' } });
  });

  it('al pasar a «Enviada» sin fecha la app apunta hoy; con fecha no la toca', () => {
    expect(withAppliedOn({}, 'enviada', '2026-12-07')).toEqual({ appliedOn: '2026-12-07' });
    expect(withAppliedOn({ appliedOn: '2026-12-01' }, 'enviada', '2026-12-07')).toEqual({ appliedOn: '2026-12-01' });
    expect(withAppliedOn({}, 'por_enviar', '2026-12-07')).toEqual({});
    const item = cand('c1', 'por_enviar', { company: 'Acme' });
    const fd = new FormData();
    fd.set('title', item.title);
    fd.set('status', 'enviada');
    fd.set('company', 'Acme');
    const patch = editPatchFromForm(fd, { type: 'candidatura', area: 'personal', item });
    expect(patch.ok && patch.value.status).toBe('enviada');
    expect(patch.ok && typeof patch.value.data?.appliedOn).toBe('string');
  });
});

describe('candidaturas: seguimiento', () => {
  it(`sin fecha propia, a los ${FOLLOW_UP_DAYS} días de enviarla; nada si no espera respuesta`, () => {
    expect(followUpDate(cand('a', 'enviada', { appliedOn: '2026-12-01' }))).toBe('2026-12-11');
    expect(followUpDate(cand('b', 'entrevistas', { appliedOn: '2026-12-01', followUpOn: '2026-12-03' }))).toBe('2026-12-03');
    expect(followUpDate(cand('c', 'por_enviar', { followUpOn: '2026-12-03' }))).toBeNull();
    expect(followUpDate(cand('d', 'descartada', { appliedOn: '2026-12-01' }))).toBeNull();
    expect(followUpDue(cand('e', 'enviada', { appliedOn: '2026-11-20' }), '2026-12-07')).toBe(true);
  });

  it('agrupa por estado en orden, las de seguimiento primero, sin las cerradas', () => {
    const items = [
      cand('1', 'enviada', { appliedOn: '2026-12-05' }),
      cand('2', 'enviada', { appliedOn: '2026-11-01' }),
      cand('3', 'por_enviar'),
      cand('4', 'aceptada'),
    ];
    expect(groupCandidaturas(items, '2026-12-07').map((s) => [s.header, s.items.map((i) => i.id)])).toEqual([
      ['Por enviar', ['3']],
      ['Enviada', ['2', '1']],
    ]);
  });

  it('la fila dice la empresa y el puesto solo si el título no los dice', () => {
    expect(candidaturaSubtitle(cand('x', 'enviada', { company: 'Acme', role: 'Backend' }, { title: 'Backend en Acme' }))).toEqual([]);
    expect(candidaturaSubtitle(cand('y', 'enviada', { company: 'Acme', role: 'Backend' }, { title: 'Oferta LinkedIn' }))).toEqual(['Acme', 'Backend']);
  });
});

describe('candidaturas: avisos', () => {
  const NOW = madridToUtc('2026-12-07', '11:00');

  it('el día del seguimiento sale un aviso «Candidatura» con cuántos días lleva', () => {
    const cs = findCandidates({ now: NOW, tz: 'Europe/Madrid', items: [cand('a', 'enviada', { appliedOn: '2026-11-20', company: 'Acme' }), cand('b', 'enviada', { appliedOn: '2026-12-05' })], upcoming: [], sent: [] });
    expect(cs.map((c) => [c.kind, c.itemId, c.detail])).toEqual([['candidatura', 'a', 'Enviada hace 17 días a Acme. ¿Escribes o llamas?']]);
  });

  it('«Hecho» en el aviso es el seguimiento hecho: no cierra la candidatura y vuelve en 10 días', async () => {
    const backend = createMemoryBackend({ now: () => NOW });
    const deps: ActDeps = { items: createItemsRepo(backend, { now: () => NOW }), people: createPeopleRepo(backend), resurfacing: createResurfacingRepo(backend, { now: () => NOW }), now: () => NOW, tz: 'Europe/Madrid' };
    const c = await deps.items.createItem({ type: 'candidatura', title: 'Acme', status: 'enviada', data: { appliedOn: '2026-11-20' } });
    const e = await deps.resurfacing.record({ itemId: c.id, subject: `item:${c.id}`, kind: 'candidatura', channel: 'web' });
    const out = await actOnEvent(deps, e.id, 'hecho');
    expect(out.message).toBe('Seguimiento hecho. Te lo recuerdo en 10 días');
    const after = (await deps.items.listItems()).find((i) => i.id === c.id)!;
    expect(after.status).toBe('enviada');
    expect(after.data.followUpOn).toBe('2026-12-17');
  });
});

import { describe, expect, it } from 'vitest';
import { applyPlan, proposePlan } from '@/lib/actions/plan';
import type { CalendarGateway, CalendarEvent } from '@/lib/calendar/client';
import { createItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { createPeopleRepo } from '@/lib/db/people';
import { freeTime, planDay } from '@/lib/hoy/plan';
import { madridToUtc } from '@/lib/time';
import { makeItem } from '../screens/setup';

const TZ = 'Europe/Madrid';
const at = (time: string) => madridToUtc('2026-12-09', time, TZ);
const task = (id: string, over: Record<string, unknown> = {}) => makeItem({ id, type: 'tarea', title: `Tarea ${id}`, status: 'pendiente', area: 'personal', createdAt: '2026-12-01T10:00:00.000Z', ...over });

describe('planificar mi día', () => {
  it('los huecos libres saltan las citas con un respiro después', () => {
    const free = freeTime([{ startsAt: at('10:00'), endsAt: at('11:00') }], at('09:00'), at('13:00'));
    expect(free.map((f) => [f.startsAt.toISOString(), f.endsAt.toISOString()])).toEqual([
      [at('09:00').toISOString(), at('10:00').toISOString()],
      [at('11:10').toISOString(), at('13:00').toISOString()],
    ]);
  });

  it('lo más urgente primero, en el primer hueco donde cabe, con su duración o 30 min', () => {
    const plan = planDay({
      now: at('09:05'),
      tz: TZ,
      busy: [{ startsAt: at('10:00'), endsAt: at('12:00') }],
      tasks: [
        task('vieja'),
        task('limite', { data: { deadline: '2026-12-08', estimateMin: 60 } }),
        task('foco', { data: { focusOn: '2026-12-09', estimateMin: 20 } }),
        task('espera', { status: 'en_espera' }),
        task('conhora', { dueAt: at('17:00').toISOString(), hasTime: true }),
        task('manana', { dueAt: madridToUtc('2026-12-10', '00:00', TZ).toISOString() }),
      ],
      dayEnd: '13:00',
    });
    // Free: 09:15–10:00 and 12:10–13:00 (starts on a quarter: 12:15). «limite» (60 min) fits in
    // neither; «foco» goes first; «vieja» (30 min) does not fit before 10:00 and goes after the cita.
    expect(plan.map((p) => [p.itemId, p.start, p.end, p.why])).toEqual([
      ['foco', '09:15', '09:35', 'Tu prioridad de hoy'],
      ['vieja', '12:15', '12:45', 'Pendiente'],
    ]);
  });

  it('la propuesta cuenta las citas del calendario y las tareas con hora; si Calendar falla, lo dice', async () => {
    const backend = createMemoryBackend();
    const items = createItemsRepo(backend);
    await items.createItem({ type: 'tarea', title: 'Con hora', area: 'trabajo', dueAt: at('09:00').toISOString(), hasTime: true });
    await items.createItem({ type: 'tarea', title: 'Llamar al seguro', area: 'personal' });
    await items.createItem({ type: 'tarea', title: 'Informe', area: 'trabajo' });
    const cita: CalendarEvent = { id: 'e', title: 'Médico', startsAt: at('09:40'), endsAt: at('11:00'), calendarId: 'c', hasRequiredReminders: false };
    const gw = { listEvents: async () => [cita] } as unknown as CalendarGateway;
    const view = await proposePlan({ items, calendar: async () => gw }, 'personal', at('08:50'), TZ);
    expect(view.calendarOk).toBe(true);
    expect(view.proposals.map((p) => [p.title, p.start])).toEqual([['Llamar al seguro', '11:15']]);
    const off = await proposePlan({ items, calendar: async () => Promise.reject(new Error('down')) }, 'todo', at('08:50'), TZ);
    expect(off.calendarOk).toBe(false);
    expect(off.proposals.map((p) => p.title).sort()).toEqual(['Informe', 'Llamar al seguro']);
  });

  it('poner en mi día da a cada tarea hoy a su hora', async () => {
    const backend = createMemoryBackend();
    const deps = { items: createItemsRepo(backend), people: createPeopleRepo(backend) };
    const t = await deps.items.createItem({ type: 'tarea', title: 'Llamar', area: 'personal' });
    expect(await applyPlan(deps, [{ itemId: t.id, start: '11:15' }], at('08:50'), TZ)).toBe(1);
    expect((await deps.items.listItems())[0]).toMatchObject({ dueAt: at('11:15').toISOString(), hasTime: true });
    await expect(applyPlan(deps, [{ itemId: t.id, start: '25:00' }], at('08:50'), TZ)).rejects.toThrow(/Hora/);
  });
});

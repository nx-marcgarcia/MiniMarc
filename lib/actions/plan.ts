/** «Planificar mi día»: the proposal (read only) and putting the chosen ones in the day. No AI. */
import { matchesArea, type AreaFilter } from '@/lib/area';
import type { CalendarGateway } from '@/lib/calendar/client';
import { planDay, type Busy, type Proposal } from '@/lib/hoy/plan';
import { madridDateTime, madridToUtc } from '@/lib/time';
import { moveItem, type ActionDeps } from './items';
import { UserError } from './result';

export type PlanView = { proposals: Proposal[]; calendarOk: boolean };

export async function proposePlan(deps: Pick<ActionDeps, 'items'> & { calendar: () => Promise<CalendarGateway> }, area: AreaFilter, now: Date, tz: string): Promise<PlanView> {
  const today = madridDateTime(now, tz).date;
  const from = madridToUtc(today, '00:00', tz);
  const to = madridToUtc(today, '23:59', tz);
  const tasks = (await deps.items.listItems({ type: 'tarea', open: true, needsReview: false })).filter((t) => matchesArea(t.area, area));
  // Every task with a time today is busy time, whatever the area filter shows.
  const timed: Busy[] = (await deps.items.listItems({ type: 'tarea', open: true }))
    .filter((t) => t.dueAt && t.hasTime && madridDateTime(new Date(t.dueAt), tz).date === today)
    .map((t) => ({ startsAt: new Date(t.dueAt!), endsAt: new Date(Date.parse(t.dueAt!) + 30 * 60_000) }));
  let events: Busy[] = [];
  let calendarOk = true;
  try {
    const all = await (await deps.calendar()).listEvents({ from, to });
    // All-day events (a whole day or more) do not take time; the copies of timed tasks are already counted.
    events = all.filter((e) => e.endsAt.getTime() - e.startsAt.getTime() < 20 * 3_600_000).map((e) => ({ startsAt: e.startsAt, endsAt: e.endsAt }));
  } catch {
    calendarOk = false;
  }
  return { proposals: planDay({ now, tz, busy: [...events, ...timed], tasks }), calendarOk };
}

export type PlanChoice = { itemId: string; start: string };

/** The chosen proposals become tasks for today at their time (and go to the «Tareas» calendar). */
export async function applyPlan(deps: ActionDeps, choices: PlanChoice[], now: Date, tz: string): Promise<number> {
  const today = madridDateTime(now, tz).date;
  let n = 0;
  for (const c of choices.slice(0, 12)) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(c.start)) throw new UserError('Hora no válida');
    await moveItem(deps, c.itemId, { dueAt: madridToUtc(today, c.start, tz).toISOString(), hasTime: true });
    n++;
  }
  return n;
}

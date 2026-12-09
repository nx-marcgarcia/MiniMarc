/**
 * «Planificar mi día» (sin IA): the open tasks placed in today's free time, most pressing first.
 * Free time is from now (rounded up to the next quarter) to the end of the day, minus the citas
 * and the tasks that already have a time, with a short break after each. A task's length is its
 * «Duración», or 30 minutes. Nothing is saved here: Marc picks which proposals stay.
 */
import type { Item } from '@/lib/db/types';
import { isOpen } from '@/lib/items/itemTypes';
import { deadlineOf, isWaiting } from '@/lib/tareas';
import { madridDateTime, madridToUtc } from '@/lib/time';
import { estimateOf } from './picks';

export const DEFAULT_TASK_MIN = 30;
export const MAX_TASK_MIN = 180;
export const BREAK_MIN = 10;
export const MAX_PROPOSALS = 6;
export const DAY_START = '09:00';
export const DAY_END = '21:00';

const MIN = 60_000;
const QUARTER = 15 * MIN;

export type Busy = { startsAt: Date; endsAt: Date };
export type Proposal = { itemId: string; title: string; start: string; end: string; minutes: number; why: string };

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Lower = more pressing; with the reason it shows. */
export function urgency(item: Item, today: string, tz: string): { score: number; why: string } {
  const deadline = deadlineOf(item);
  const due = item.dueAt ? madridDateTime(new Date(item.dueAt), tz).date : null;
  if (deadline && deadline < today) return { score: 0, why: 'Su fecha límite ya pasó' };
  if (due && due < today) return { score: 1, why: 'Atrasada' };
  if (item.data.focusOn === today) return { score: 1.5, why: 'Tu prioridad de hoy' };
  if (deadline && daysBetween(today, deadline) <= 3) return { score: 2, why: daysBetween(today, deadline) === 0 ? 'Su fecha límite es hoy' : `Su fecha límite es en ${daysBetween(today, deadline)} días` };
  if (due === today) return { score: 3, why: 'Era para hoy' };
  // The rest: the oldest first, so nothing waits forever.
  const age = Math.max(0, daysBetween(item.createdAt.slice(0, 10), today));
  return { score: 10 - Math.min(age, 60) / 10, why: age >= 14 ? `Lleva ${Math.floor(age / 7)} semanas esperando` : 'Pendiente' };
}

/** What can be planned: open, not waiting, not already with a time today, not repeating. */
function plannable(item: Item, today: string, tz: string): boolean {
  if (item.type !== 'tarea' || !isOpen(item) || isWaiting(item) || item.data.recurrence) return false;
  if (item.dueAt && item.hasTime && madridDateTime(new Date(item.dueAt), tz).date >= today) return false;
  if (item.dueAt && madridDateTime(new Date(item.dueAt), tz).date > today) return false;
  return true;
}

/** Today's free intervals between `from` and the end of the day. */
export function freeTime(busy: Busy[], from: Date, dayEnd: Date): Busy[] {
  const taken = busy
    .map((b) => ({ startsAt: b.startsAt, endsAt: new Date(b.endsAt.getTime() + BREAK_MIN * MIN) }))
    .filter((b) => b.endsAt > from && b.startsAt < dayEnd)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const free: Busy[] = [];
  let cursor = from;
  for (const b of taken) {
    if (b.startsAt > cursor) free.push({ startsAt: cursor, endsAt: b.startsAt });
    if (b.endsAt > cursor) cursor = b.endsAt;
  }
  if (cursor < dayEnd) free.push({ startsAt: cursor, endsAt: dayEnd });
  return free;
}

export function planDay(input: { now: Date; tz: string; busy: Busy[]; tasks: Item[]; dayStart?: string; dayEnd?: string }): Proposal[] {
  const { now, tz } = input;
  const today = madridDateTime(now, tz).date;
  const start = madridToUtc(today, input.dayStart ?? DAY_START, tz);
  const end = madridToUtc(today, input.dayEnd ?? DAY_END, tz);
  const from = new Date(Math.ceil(Math.max(now.getTime(), start.getTime()) / QUARTER) * QUARTER);
  const slots = freeTime(input.busy, from, end);
  const ranked = input.tasks
    .filter((t) => plannable(t, today, tz))
    .map((t) => ({ t, ...urgency(t, today, tz) }))
    .sort((a, b) => a.score - b.score || a.t.createdAt.localeCompare(b.t.createdAt));

  const out: Proposal[] = [];
  for (const { t, why } of ranked) {
    if (out.length >= MAX_PROPOSALS) break;
    const minutes = Math.min(estimateOf(t) ?? DEFAULT_TASK_MIN, MAX_TASK_MIN);
    // Every start on a quarter, so the times stay tidy (11:15, not 11:10).
    const startOf = (slot: Busy) => new Date(Math.ceil(slot.startsAt.getTime() / QUARTER) * QUARTER);
    const slot = slots.find((x) => x.endsAt.getTime() - startOf(x).getTime() >= minutes * MIN);
    if (!slot) continue;
    const s = startOf(slot);
    const e = new Date(s.getTime() + minutes * MIN);
    // The rest of the slot, after a short break.
    slot.startsAt = new Date(e.getTime() + BREAK_MIN * MIN);
    if (slot.startsAt >= slot.endsAt) slots.splice(slots.indexOf(slot), 1);
    out.push({ itemId: t.id, title: t.title, start: madridDateTime(s, tz).time, end: madridDateTime(e, tz).time, minutes, why });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

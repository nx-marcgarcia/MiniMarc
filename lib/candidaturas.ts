/**
 * Candidaturas (bloque 6 v2): where each application is and when to chase it. Pure; the pages and
 * the resurfacing read it. Days are Madrid "YYYY-MM-DD".
 */
import type { Item } from '@/lib/db/types';
import { ITEM_TYPES, isOpen } from '@/lib/items/itemTypes';

/** Without a follow-up date, chase an application this many days after sending it. */
export const FOLLOW_UP_DAYS = 10;
/** States still waiting for an answer from the company. */
const AWAITING = new Set(['enviada', 'entrevistas']);

const str = (v: unknown) => (typeof v === 'string' && v ? v : null);

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const companyOf = (item: Item) => str(item.data.company);
export const roleOf = (item: Item) => str(item.data.role);
export const appliedOn = (item: Item) => str(item.data.appliedOn);

/** When to chase it: its own date, else FOLLOW_UP_DAYS after sending; null when not waiting for an answer. */
export function followUpDate(item: Item): string | null {
  if (item.type !== 'candidatura' || !isOpen(item) || !AWAITING.has(item.status)) return null;
  const own = str(item.data.followUpOn);
  if (own) return own;
  const sent = appliedOn(item);
  return sent ? addDays(sent, FOLLOW_UP_DAYS) : null;
}

export const followUpDue = (item: Item, today: string) => {
  const day = followUpDate(item);
  return day !== null && day <= today;
};

/** «Acme · Desarrollador» under the title (when the title does not already say it). */
export function candidaturaSubtitle(item: Item): string[] {
  const parts: string[] = [];
  const company = companyOf(item);
  const role = roleOf(item);
  const title = item.title.toLocaleLowerCase('es');
  if (company && !title.includes(company.toLocaleLowerCase('es'))) parts.push(company);
  if (role && !title.includes(role.toLocaleLowerCase('es'))) parts.push(role);
  return parts;
}

export type CandidaturaSection = { key: string; header: string; items: Item[] };

/** Open applications by state, in the order they advance; the chase-due ones first in each. */
export function groupCandidaturas(items: Item[], today: string): CandidaturaSection[] {
  const open = items.filter((i) => i.type === 'candidatura' && isOpen(i));
  const states = ITEM_TYPES.candidatura.states.filter((s) => !(ITEM_TYPES.candidatura.doneStates as readonly string[]).includes(s.id));
  return states
    .map((s) => ({
      key: s.id,
      header: s.label,
      items: open
        .filter((i) => i.status === s.id)
        .sort((a, b) => Number(followUpDue(b, today)) - Number(followUpDue(a, today)) || b.updatedAt.localeCompare(a.updatedAt)),
    }))
    .filter((s) => s.items.length > 0);
}

/** On entering «Enviada» without a date, the app notes today. */
export function withAppliedOn(data: Record<string, unknown>, status: string, today: string): Record<string, unknown> {
  return status === 'enviada' && !data.appliedOn ? { ...data, appliedOn: today } : data;
}

/** After a follow-up: the next one, FOLLOW_UP_DAYS from today. */
export function nextFollowUp(data: Record<string, unknown>, today: string): Record<string, unknown> {
  return { ...data, followUpOn: addDays(today, FOLLOW_UP_DAYS) };
}

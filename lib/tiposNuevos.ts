/**
 * Decisiones, Documentos y Lugares (bloque 6 v2): their lists and what each row says. Pure.
 * Days are Madrid "YYYY-MM-DD".
 */
import type { Item } from '@/lib/db/types';
import { ITEM_TYPES, isOpen, type ItemTypeId } from '@/lib/items/itemTypes';

/** A document due within this many days gets a notice and shows first. */
export const EXPIRY_WARN_DAYS = 30;

const str = (v: unknown) => (typeof v === 'string' && v ? v : null);

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export const expiresOn = (item: Item) => (item.type === 'documento' ? str(item.data.expiresOn) : null);
export const reviewDecisionOn = (item: Item) => (item.type === 'decision' && item.status === 'tomada' ? str(item.data.reviewOn) : null);

/** Days until a document is due (negative: already past); null without a date or when closed. */
export function daysToExpiry(item: Item, today: string): number | null {
  const on = expiresOn(item);
  return on && isOpen(item) ? daysBetween(today, on) : null;
}

const DOC_KINDS: Record<string, string> = {
  factura: 'Factura',
  garantia: 'Garantía',
  contrato: 'Contrato',
  seguro: 'Seguro',
  identidad: 'Identidad',
  suscripcion: 'Suscripción',
  otro: 'Otro',
};

/** The extra words under a row's title, for these three types. */
export function rowParts(item: Item, today: string, day: (d: string) => string): string[] {
  const parts: string[] = [];
  if (item.type === 'documento') {
    const kind = str(item.data.kind);
    if (kind) parts.push(DOC_KINDS[kind] ?? kind);
    const issuer = str(item.data.issuer);
    if (issuer) parts.push(issuer);
    const left = daysToExpiry(item, today);
    const on = expiresOn(item);
    if (left !== null && on) parts.push(left < 0 ? `Venció ${day(on)}` : left <= EXPIRY_WARN_DAYS ? `Vence ${day(on)}` : `vence ${day(on)}`);
  }
  if (item.type === 'decision') {
    const decided = str(item.data.decidedOn);
    if (item.status === 'tomada' && decided) parts.push(`decidida ${day(decided)}`);
    const review = reviewDecisionOn(item);
    if (review) parts.push(review <= today ? 'Toca revisarla' : `revisar ${day(review)}`);
  }
  if (item.type === 'lugar') {
    const cat = str(item.data.category);
    const city = str(item.data.city);
    if (cat) parts.push(cat);
    if (city) parts.push(city);
    if (typeof item.data.rating === 'number') parts.push('★'.repeat(item.data.rating));
    const by = str(item.data.recommendedBy);
    if (by) parts.push(`de ${by}`);
  }
  return parts;
}

export type TypeSection = { key: string; header: string; items: Item[]; footer?: string };

/** Every state of the type as a section (the closed ones too: a visited place is still worth keeping), in the registry's order. */
export function sectionsByState(type: ItemTypeId, items: Item[], sort: (a: Item, b: Item) => number): TypeSection[] {
  return ITEM_TYPES[type].states
    .map((s) => ({ key: s.id, header: s.label, items: items.filter((i) => i.type === type && i.status === s.id && !i.archived).sort(sort) }))
    .filter((s) => s.items.length > 0);
}

/** Documents: the soonest due first, the ones without a date last. */
export const byExpiry = (a: Item, b: Item) => (expiresOn(a) ?? '9999').localeCompare(expiresOn(b) ?? '9999') || a.title.localeCompare(b.title, 'es');
export const newestFirst = (a: Item, b: Item) => b.updatedAt.localeCompare(a.updatedAt);

/**
 * Historial (0019): a change in words, and how to go back to before it. Pure; no server imports
 * (the sheet shows the lines).
 */
import type { HistoryChanges, HistoryEntry } from '@/lib/db/history';
import type { ItemPatch } from '@/lib/db/types';
import { ITEM_TYPES, isItemType } from '@/lib/items/itemTypes';

const short = (v: unknown, max = 40) => {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
const typeLabel = (t: unknown) => (isItemType(t) ? ITEM_TYPES[t].plural : String(t ?? ''));
const stateLabel = (type: unknown, s: unknown) => (isItemType(type) ? ITEM_TYPES[type].states.find((x) => x.id === s)?.label : null) ?? String(s ?? '');

/** One line per changed field: «Estado: Semilla → En marcha», «Título: «a» → «b»», «Notas cambiadas»… */
export function describeChanges(changes: HistoryChanges, currentType: string): string[] {
  const lines: string[] = [];
  const typeAfter = changes.type?.to ?? currentType;
  const typeBefore = changes.type?.from ?? currentType;
  if (changes.deleted_at) lines.push(changes.deleted_at.to ? 'A la papelera' : 'Recuperado de la papelera');
  if (changes.type) lines.push(`Lista: ${typeLabel(changes.type.from)} → ${typeLabel(changes.type.to)}`);
  if (changes.title) lines.push(`Título: «${short(changes.title.from)}» → «${short(changes.title.to)}»`);
  if (changes.status && !changes.type) lines.push(`Estado: ${stateLabel(typeBefore, changes.status.from)} → ${stateLabel(typeAfter, changes.status.to)}`);
  if (changes.archived) lines.push(changes.archived.to ? 'Archivado' : 'Sacado del archivo');
  if (changes.notes) lines.push(changes.notes.to ? (changes.notes.from ? 'Notas cambiadas' : 'Notas añadidas') : 'Notas borradas');
  if (changes.due_at || changes.has_time) lines.push(changes.due_at && !changes.due_at.to ? 'Fecha quitada' : 'Fecha cambiada');
  if (changes.area) lines.push(`Área: ${changes.area.to === 'trabajo' ? 'Trabajo' : 'Personal'}`);
  if (changes.data && !changes.type) lines.push('Campos cambiados');
  if (changes.tags) lines.push('Tags cambiados');
  if (changes.project_id) lines.push(changes.project_id.to ? 'Movido a un proyecto' : 'Sacado del proyecto');
  if (changes.person_id) lines.push('Persona cambiada');
  if (changes.store_id) lines.push('Tienda cambiada');
  if (changes.link) lines.push(changes.link.to ? 'Enlace cambiado' : 'Enlace quitado');
  return lines;
}

const asString = (v: unknown) => (typeof v === 'string' ? v : null);

/**
 * The patch that puts back what the item had before this change. Not the papelera (it has its own
 * «Recuperar»). Everything else the change touched goes back at once (a wrong classification —
 * type, status and fields — is undone together).
 */
export function restorePatch(entry: Pick<HistoryEntry, 'changes'>): ItemPatch {
  const c = entry.changes;
  const p: ItemPatch = {};
  if (c.title && typeof c.title.from === 'string' && c.title.from.trim()) p.title = c.title.from;
  if (c.notes) p.notes = asString(c.notes.from);
  if (c.type && isItemType(c.type.from)) p.type = c.type.from;
  if (c.status && typeof c.status.from === 'string') p.status = c.status.from;
  if (c.data && c.data.from && typeof c.data.from === 'object') p.data = c.data.from as Record<string, unknown>;
  if (c.due_at) p.dueAt = asString(c.due_at.from);
  if (c.has_time) p.hasTime = Boolean(c.has_time.from);
  if (c.tags) p.tags = Array.isArray(c.tags.from) ? (c.tags.from as string[]) : [];
  if (c.area) p.area = c.area.from === 'trabajo' || c.area.from === 'personal' ? c.area.from : null;
  if (c.archived) p.archived = Boolean(c.archived.from);
  if (c.project_id) p.projectId = asString(c.project_id.from);
  if (c.person_id) p.personId = asString(c.person_id.from);
  if (c.store_id) p.storeId = asString(c.store_id.from);
  if (c.link) p.link = asString(c.link.from);
  return p;
}

/** Whether «Volver a antes» has anything to put back (a papelera-only change has not). */
export const canRestore = (entry: Pick<HistoryEntry, 'changes'>) => Object.keys(restorePatch(entry)).length > 0;

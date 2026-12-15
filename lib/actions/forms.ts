/**
 * Client-side reading of the add/edit sheets. Pure, so the rules are tested without a DOM.
 * Validation errors come back as results: the sheet shows them and keeps the typed text.
 */
import { withAppliedOn } from '@/lib/candidaturas';
import { RELATIONS, type Area, type Item, type ItemType, type Person, type Relation } from '@/lib/db/types';
import { isValidStatus, ITEM_TYPES } from '@/lib/items/itemTypes';
import { isReadingState } from '@/lib/libros';
import { isValidDate, toDue } from '@/lib/time';
import type { MovePatch } from './items';
import { fail, ok, type ActionResult } from './result';
import { parseSubtasks } from '@/lib/subtasks';
import { hasWaitingData, WAITING, withoutWaiting } from '@/lib/tareas';
import { madridToday } from './today';

const text = (fd: FormData, name: string) => String(fd.get(name) ?? '').trim();

export function newItemFormError(fd: FormData): string | null {
  return text(fd, 'title') ? null : 'Escribe un título.';
}

export function personFormError(fd: FormData): string | null {
  if (!text(fd, 'name')) return 'Escribe un nombre.';
  const email = text(fd, 'email');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'El correo no es válido.';
  const relation = text(fd, 'relation');
  if (relation && !(RELATIONS as readonly string[]).includes(relation)) return 'La relación no es válida.';
  return null;
}

/** "camiseta: M" per line → { camiseta: 'M' }. Lines without a colon are skipped. */
export function parseSizes(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    const key = line.slice(0, i).trim();
    const value = line.slice(i + 1).trim();
    if (key && value) out[key] = value;
  }
  return out;
}

/** The inverse of parseSizes, for the edit sheet's textarea. */
export function sizesToText(sizes: Record<string, string>): string {
  return Object.entries(sizes)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
}

/**
 * The person sheet's profile fields → the patch for updatePerson. Only the fields the form carries
 * are in the patch (an older form without them never wipes a profile); an empty one clears it.
 */
export function personProfileFromForm(fd: FormData): Partial<
  Pick<Person, 'alias' | 'relation' | 'likes' | 'dislikes' | 'sizes' | 'contact'>
> {
  const patch: ReturnType<typeof personProfileFromForm> = {};
  if (fd.has('alias')) patch.alias = text(fd, 'alias').split(',').map((a) => a.trim()).filter(Boolean);
  if (fd.has('relation')) patch.relation = (text(fd, 'relation') || null) as Relation | null;
  if (fd.has('likes')) patch.likes = text(fd, 'likes') || null;
  if (fd.has('dislikes')) patch.dislikes = text(fd, 'dislikes') || null;
  if (fd.has('sizes')) patch.sizes = parseSizes(text(fd, 'sizes'));
  if (fd.has('email') || fd.has('phone')) {
    const email = text(fd, 'email');
    const phone = text(fd, 'phone');
    patch.contact = { ...(email && { email }), ...(phone && { phone }) };
  }
  return patch;
}

/** The person-date sheet: a label and a real date. */
export function dateFormError(fd: FormData): string | null {
  if (!text(fd, 'label')) return 'Escribe una etiqueta.';
  if (!isValidDate(text(fd, 'date'))) return 'La fecha no es válida.';
  return null;
}

// ---------- Campos propios de cada tipo (items.data) ----------

type FieldSpec = { key: string; kind: 'int' | 'money' | 'text' | 'subtasks'; error?: string };

const PRICE_ERROR = 'El precio no es válido.';
/** A repeating task counts its next date from its own: without one there is nothing to count from. */
export const REPEAT_NEEDS_DATE = 'Para repetirla, la tarea necesita fecha.';
export const DEADLINE_BEFORE_DATE = 'La fecha límite no puede ser anterior a la fecha prevista.';

/** The fields of each type the forms edit (the registry's schema is the real validator). */
const DATA_FIELDS: Partial<Record<ItemType, FieldSpec[]>> = {
  compra: [
    { key: 'quantity', kind: 'int', error: 'La cantidad no es válida.' },
    { key: 'price', kind: 'money', error: PRICE_ERROR },
    { key: 'variant', kind: 'text' },
    { key: 'urgency', kind: 'text', error: 'La urgencia no es válida.' },
  ],
  regalo: [
    { key: 'approxPrice', kind: 'money', error: PRICE_ERROR },
    { key: 'occasion', kind: 'text' },
  ],
  tarea: [
    { key: 'recurrence', kind: 'text', error: 'La repetición no es válida.' },
    { key: 'subtasks', kind: 'subtasks', error: 'Las subtareas no son válidas.' },
    { key: 'deadline', kind: 'text', error: 'La fecha límite no es válida.' },
    { key: 'estimateMin', kind: 'int', error: 'La duración no es válida.' },
    { key: 'waitingFor', kind: 'text' },
    { key: 'reviewOn', kind: 'text', error: 'La fecha para volver a mirarla no es válida.' },
  ],
  libro: [
    { key: 'rating', kind: 'int', error: 'La valoración va de 1 a 5.' },
    { key: 'pages', kind: 'int', error: 'Las páginas no son válidas.' },
  ],
  idea: [
    { key: 'category', kind: 'text' },
    { key: 'potential', kind: 'int', error: 'El potencial va de 1 a 5.' },
    { key: 'nextStep', kind: 'text' },
  ],
  decision: [
    { key: 'options', kind: 'text' },
    { key: 'reason', kind: 'text' },
    { key: 'decidedOn', kind: 'text', error: 'La fecha de la decisión no es válida.' },
    { key: 'reviewOn', kind: 'text', error: 'La fecha para revisarla no es válida.' },
  ],
  documento: [
    { key: 'kind', kind: 'text', error: 'El tipo de documento no es válido.' },
    { key: 'reference', kind: 'text' },
    { key: 'issuer', kind: 'text' },
    { key: 'expiresOn', kind: 'text', error: 'La fecha de vencimiento no es válida.' },
  ],
  lugar: [
    { key: 'category', kind: 'text' },
    { key: 'city', kind: 'text' },
    { key: 'recommendedBy', kind: 'text' },
    { key: 'rating', kind: 'int', error: 'La valoración va de 1 a 5.' },
  ],
  video: [{ key: 'category', kind: 'text' }],
  candidatura: [
    { key: 'company', kind: 'text' },
    { key: 'role', kind: 'text' },
    { key: 'appliedOn', kind: 'text', error: 'La fecha de envío no es válida.' },
    { key: 'followUpOn', kind: 'text', error: 'La fecha de seguimiento no es válida.' },
    { key: 'cv', kind: 'text' },
    { key: 'contact', kind: 'text' },
    { key: 'salary', kind: 'text' },
  ],
};

/**
 * The type's own fields from a form, over what the item already has (`base`): a field the form does
 * not carry is left alone, an empty one is removed, and the result must pass the type's schema.
 * "12,50" and "12.5" are both prices.
 */
export function dataFromForm(type: ItemType, fd: FormData, base: Record<string, unknown>): ActionResult<Record<string, unknown>> {
  const specs = DATA_FIELDS[type];
  if (!specs) return ok(base);
  const out: Record<string, unknown> = { ...base };
  for (const spec of specs) {
    if (!fd.has(spec.key)) continue;
    const raw = text(fd, spec.key);
    if (spec.kind === 'subtasks') {
      const list = parseSubtasks(raw);
      if (list.length === 0) delete out[spec.key];
      else out[spec.key] = list;
    } else if (raw === '') {
      delete out[spec.key];
    } else if (spec.kind === 'int') {
      if (!/^\d+$/.test(raw)) return fail(spec.error ?? 'Revisa los campos.');
      out[spec.key] = Number(raw);
    } else if (spec.kind === 'money') {
      if (!/^\d+([.,]\d{1,2})?$/.test(raw)) return fail(spec.error ?? 'Revisa los campos.');
      out[spec.key] = Number(raw.replace(',', '.'));
    } else {
      out[spec.key] = raw;
    }
  }
  // Planning a task after its deadline is almost always a slip.
  const planned = text(fd, 'dueDate');
  if (type === 'tarea' && typeof out.deadline === 'string' && planned && out.deadline < planned) return fail(DEADLINE_BEFORE_DATE);
  const parsed = ITEM_TYPES[type].fields.safeParse(out);
  if (parsed.success) return ok(parsed.data);
  const bad = specs.find((s) => s.key === parsed.error.issues[0]?.path[0]);
  return fail(bad?.error ?? 'Revisa los campos.');
}

/** The edit sheet's fields → the patch for moveItem. `type`/`area` come from the sheet's controls. */
export function editPatchFromForm(
  fd: FormData,
  /** `item`: the item being edited. With it, a sheet that keeps its type also sends its status and own fields. */
  opts: { type: ItemType; area: Area; reviewMode?: boolean; item?: Item },
): ActionResult<MovePatch> {
  const titleError = newItemFormError(fd);
  if (titleError) return fail(titleError);
  const patch: MovePatch = { title: text(fd, 'title'), notes: text(fd, 'notes') || null, type: opts.type };
  if (opts.type === 'tarea') {
    patch.area = opts.area;
    try {
      Object.assign(patch, toDue(text(fd, 'dueDate'), text(fd, 'dueTime')));
    } catch {
      return fail('La fecha no es válida.');
    }
  }
  patch.personId = opts.type === 'regalo' ? text(fd, 'personId') || null : null;
  if (opts.type === 'libro') {
    patch.author = text(fd, 'author') || null;
    if (fd.has('link')) patch.link = text(fd, 'link') || null;
    const state = text(fd, 'readingState');
    if (isReadingState(state)) patch.readingState = state;
  }
  // Same type as before: its state and its own fields. Another type restarts them (the repo does it).
  if (opts.item && opts.item.type === opts.type) {
    const status = text(fd, 'status');
    if (status && status !== opts.item.status && isValidStatus(opts.type, status)) patch.status = status;
    const data = dataFromForm(opts.type, fd, opts.item.data);
    if (!data.ok) return fail(data.error);
    if (JSON.stringify(data.value) !== JSON.stringify(opts.item.data)) patch.data = data.value;
  }
  // En espera: the app notes since when; leaving it clears what only made sense while waiting.
  if (opts.item && opts.item.type === 'tarea' && opts.type === 'tarea') {
    const status = patch.status ?? opts.item.status;
    const data = patch.data ?? opts.item.data;
    if (status === WAITING) {
      if (!data.waitingSince) patch.data = { ...data, waitingSince: madridToday() };
    } else if (hasWaitingData(data)) {
      patch.data = withoutWaiting(data);
    }
  }
  // Candidatura: entering «Enviada» without a date notes today.
  if (opts.item && opts.item.type === 'candidatura' && opts.type === 'candidatura') {
    const status = patch.status ?? opts.item.status;
    const data = patch.data ?? opts.item.data;
    const next = withAppliedOn(data, status, madridToday());
    if (next !== data) patch.data = next;
  }
  // Decisión: taking it without a date notes today.
  if (opts.item && opts.item.type === 'decision' && opts.type === 'decision') {
    const status = patch.status ?? opts.item.status;
    const data = patch.data ?? opts.item.data;
    if (status === 'tomada' && !data.decidedOn) patch.data = { ...data, decidedOn: madridToday() };
  }
  // The "Proyecto" select is only there once 0014 is applied: without it, the project is not touched.
  if (fd.has('projectId')) {
    const projectId = text(fd, 'projectId') || null;
    if (projectId !== (opts.item?.projectId ?? null)) patch.projectId = projectId;
  }
  // The "Tienda" select only appears once the stores are loaded: without it, the store is not touched.
  if (opts.type === 'compra' && fd.has('storeId')) {
    const storeId = text(fd, 'storeId') || null;
    if (storeId !== (opts.item?.storeId ?? null)) patch.storeId = storeId;
  }
  if (opts.type === 'tarea' && text(fd, 'recurrence') && !patch.dueAt) return fail(REPEAT_NEEDS_DATE);
  if (opts.reviewMode) patch.needsReview = false;
  return ok(patch);
}

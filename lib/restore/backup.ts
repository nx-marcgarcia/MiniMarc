/**
 * Reading a copy («Tus datos» JSON, with or without photos) for «Restaurar». Pure and lenient: an
 * item that does not look like one is counted and left out, never a reason to refuse the file.
 * No server imports: the browser reads the file and sends the restore in small parts.
 */
import { z } from 'zod';
import type { Item } from '@/lib/db/types';
import { isItemType } from '@/lib/items/itemTypes';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What a restore needs of an item; the rest of its fields travel as they were exported. */
const backupItem = z
  .object({
    id: z.string().regex(UUID),
    type: z.string().refine(isItemType),
    title: z.string().min(1),
    createdAt: z.string().optional(),
    deletedAt: z.string().nullable().optional(),
  })
  .passthrough();

export type BackupItem = z.infer<typeof backupItem> & Partial<Item>;

export type Backup = {
  exportedAt: string | null;
  items: BackupItem[];
  /** Items in the copy's papelera: not restored. */
  deleted: number;
  invalid: number;
  photos: { itemId: string; path: string }[];
  photoFiles: Record<string, { mimeType: string; data: string }>;
  relations: { aId: string; bId: string }[];
  peopleIds: string[];
  projectIds: string[];
};

export function parseBackup(json: unknown): Backup {
  if (!json || typeof json !== 'object' || !Array.isArray((json as { items?: unknown }).items)) {
    throw new Error('Ese archivo no es una copia de Mi cerebro.');
  }
  const raw = json as Record<string, unknown>;
  const items: BackupItem[] = [];
  let invalid = 0;
  let deleted = 0;
  for (const it of raw.items as unknown[]) {
    const p = backupItem.safeParse(it);
    if (!p.success) invalid++;
    else if (p.data.deletedAt) deleted++;
    else items.push(p.data as BackupItem);
  }
  const list = (k: string) => (Array.isArray(raw[k]) ? (raw[k] as Record<string, unknown>[]) : []);
  return {
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : null,
    items,
    deleted,
    invalid,
    photos: list('photos')
      .filter((p) => typeof p.itemId === 'string' && typeof p.path === 'string')
      .map((p) => ({ itemId: String(p.itemId), path: String(p.path) })),
    photoFiles: raw.photoFiles && typeof raw.photoFiles === 'object' ? (raw.photoFiles as Backup['photoFiles']) : {},
    relations: list('relations')
      .filter((r) => typeof r.aId === 'string' && typeof r.bId === 'string')
      .map((r) => ({ aId: String(r.aId), bId: String(r.bId) })),
    peopleIds: list('people').map((p) => String(p.id)),
    projectIds: list('projects').map((p) => String(p.id)),
  };
}

export type RestorePlan = {
  /** In the copy and in the app already: left alone. */
  present: number;
  missing: BackupItem[];
  /** Photos of missing items whose image the copy carries. */
  photos: { itemId: string; path: string }[];
  /** Photos of missing items the copy only names (a JSON without photos). */
  photosWithoutImage: number;
  relations: { aId: string; bId: string }[];
};

/** What a restore would do, given the ids the app already has (in use or in its papelera). */
export function planRestore(backup: Backup, existingIds: ReadonlySet<string>): RestorePlan {
  const missing = backup.items.filter((i) => !existingIds.has(i.id));
  const missingIds = new Set(missing.map((i) => i.id));
  const photos = backup.photos.filter((p) => missingIds.has(p.itemId));
  const withImage = photos.filter((p) => backup.photoFiles[p.path]);
  const known = new Set([...existingIds, ...missingIds]);
  return {
    present: backup.items.length - missing.length,
    missing,
    photos: withImage,
    photosWithoutImage: photos.length - withImage.length,
    relations: backup.relations.filter((r) => known.has(r.aId) && known.has(r.bId) && (missingIds.has(r.aId) || missingIds.has(r.bId))),
  };
}

/** The new item a backup item becomes: its own fields, never its Calendar event nor its papelera date. */
export function toNewItem(b: BackupItem, known: { people: ReadonlySet<string>; projects: ReadonlySet<string>; stores: ReadonlySet<string> }) {
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
  return {
    type: b.type as Item['type'],
    title: b.title,
    notes: str(b.notes),
    area: b.area === 'trabajo' || b.area === 'personal' ? b.area : null,
    dueAt: str(b.dueAt),
    hasTime: Boolean(b.hasTime),
    status: str(b.status) ?? undefined,
    personId: b.personId && known.people.has(b.personId) ? b.personId : null,
    projectId: b.projectId && known.projects.has(b.projectId) ? b.projectId : null,
    storeId: b.storeId && known.stores.has(b.storeId) ? b.storeId : null,
    origin: b.origin === 'siri' || b.origin === 'extension' ? b.origin : 'web',
    needsReview: Boolean(b.needsReview),
    sourceText: str(b.sourceText),
    author: str(b.author),
    link: str(b.link),
    linkTitle: str(b.linkTitle),
    linkImage: str(b.linkImage),
    linkSite: str(b.linkSite),
    location: str(b.location),
    data: b.data && typeof b.data === 'object' ? b.data : {},
    priority: b.priority === 'baja' || b.priority === 'media' || b.priority === 'alta' ? b.priority : null,
    remindAt: str(b.remindAt),
    pinned: Boolean(b.pinned),
    archived: Boolean(b.archived),
    tags: Array.isArray(b.tags) ? b.tags.filter((t): t is string => typeof t === 'string') : [],
    photoText: str(b.photoText),
  } satisfies Partial<Item>;
}

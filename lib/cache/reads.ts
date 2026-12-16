/**
 * Marc's data as the pages read it, cached per session with `'use cache: private'`.
 *
 * Private caches read the session cookies inside the scope and are never stored on the server
 * across requests: they dedupe within a request, and the client router keeps the rendered result
 * for the profile's `stale` time (next.config.ts `cacheLife`), so going back to a screen, or a
 * prefetched one, paints without a server round-trip. With a stale time of at least 5 minutes
 * ('userData') the content is part of the per-session App Shell that links prefetch.
 *
 * Every read is tagged with the scopes it shows (lib/cache/tags.ts) and every write action
 * invalidates them (lib/actions/run.ts); a Server Action that invalidates also clears the whole
 * client router cache, so Marc never sees stale data after his own write. Writes from elsewhere
 * (Siri, the extension, the hourly job, after() previews) call revalidateTag for the user's tags,
 * and the app refreshes its screen when it returns to the foreground (RefreshOnReturn), since
 * the private results live in the client router where a server-side revalidation cannot reach.
 */
import { matchesArea, type AreaFilter } from '@/lib/area';
import type { Project } from '@/lib/db/projects';
import { buildReview } from '@/lib/revision';
import { PROJECT_TYPE_ORDER, projectSummary, type ProjectSummary } from '@/lib/projects';
import { cacheLife } from 'next/cache';
import { listArchivo, listByType, listLibros, listPapelera, listRecent, listRegalos, listSinClasificar, listTareas } from '@/lib/actions/items';
import { listPersonas, NEXT_DATE_WINDOW_DAYS } from '@/lib/actions/people';
import { giftHistory, occasionsWithGifts } from '@/lib/regalos';
import { sessionDeps } from '@/lib/actions/server';
import { parseWeekParam, weekRange } from '@/lib/agenda/week';
import { madridToday } from '@/lib/actions/today';
import { weekHeadlineMode } from '@/lib/digest/headlineCache';
import { buildDigestDeferred, buildWeekDigestDeferred } from '@/lib/digest/server';
import type { CalendarEvent } from '@/lib/calendar/client';
import { calendarGatewayFor } from '@/lib/calendar/server';
import { toSyncError, type SyncErrorCode } from '@/lib/calendar/taskSync';
import { createSettingsRepo, loadSettingsOrDefaults } from '@/lib/db/settings';
import { createSupabaseItemsRepo } from '@/lib/db/items';
import { emptyIfTableMissing } from '@/lib/db/missingTable';
import { createSupabaseLinksRepo } from '@/lib/db/links';
import { createSupabasePeopleRepo } from '@/lib/db/people';
import { createSupabaseStoresRepo } from '@/lib/db/stores';
import { toCards } from '@/lib/enlaces';
import { DATE_WINDOW_DAYS, findCandidates } from '@/lib/resurfacing/candidates';
import { pickForToday } from '@/lib/resurfacing/today';
import { hoyPicks } from '@/lib/hoy/picks';
import { isOpen } from '@/lib/items/itemTypes';
import type { ItemType } from '@/lib/db/types';
import { countPhotos, loadPhotoMap } from '@/lib/photos/server';
import { createClient, requireUser } from '@/lib/supabase/server';
import { DEFAULT_TZ, toMadrid } from '@/lib/time';
import { tagUserData } from './server';
import { collectionItems, groupCollection } from '@/lib/collections';
import { createSupabaseCollectionsRepo } from '@/lib/db/collections';
import { createSupabaseRelationsRepo } from '@/lib/db/relations';
import { createSupabaseSearch } from '@/lib/search/supabase';

// ---------- Item lists ----------

export async function readRecent() {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items', 'people']);
  const [recent, people] = await Promise.all([listRecent(deps, new Date()), deps.people.listPeople()]);
  const photos = await loadPhotoMap([...recent.personal, ...recent.trabajo]);
  return { ...recent, people, photos, today: madridToday() };
}

export async function readTareas(area: AreaFilter) {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items']);
  const items = await listTareas(deps, area);
  return { items, photos: await loadPhotoMap(items), today: madridToday() };
}

export async function readByType(type: ItemType) {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items']);
  const items = await listByType(deps, type);
  return { items, photos: await loadPhotoMap(items), today: madridToday() };
}

/** Compras: what is open, what was bought (newest first, the last 50) and the stores, for the grouping. */
export async function readCompras() {
  'use cache: private';
  cacheLife('userData');
  const [{ userId, deps }, client] = await Promise.all([sessionDeps(), createClient()]);
  tagUserData(userId, ['items']);
  const [items, all, stores] = await Promise.all([
    listByType(deps, 'compra'),
    deps.items.listItems({ type: 'compra', needsReview: false, archived: false }),
    emptyIfTableMissing(createSupabaseStoresRepo(client).listStores()),
  ]);
  const history = all
    .filter((i) => !isOpen(i))
    .sort((a, b) => Date.parse(b.completedAt ?? b.createdAt) - Date.parse(a.completedAt ?? a.createdAt))
    .slice(0, 50);
  return {
    items,
    history,
    stores: stores.map(({ id, name, domain, favicon }) => ({ id, name, domain, favicon })),
    photos: await loadPhotoMap(items),
    today: madridToday(),
  };
}

/** Enlaces: every link item not archived (por ver and vistos), with its saved previews, as cards. */
export async function readEnlaces() {
  'use cache: private';
  cacheLife('userData');
  const [{ userId, deps }, client] = await Promise.all([sessionDeps(), createClient()]);
  tagUserData(userId, ['items']);
  const [items, links] = await Promise.all([
    deps.items.listItems({ type: 'enlace', needsReview: false, archived: false }),
    emptyIfTableMissing(createSupabaseLinksRepo(client).listLinks()),
  ]);
  return { cards: toCards(items, links) };
}

/** Ideas: every idea not archived, discarded ones included (the screen filters them out until asked). */
export async function readIdeas() {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items']);
  const ideas = await deps.items.listItems({ type: 'idea', needsReview: false, archived: false });
  return { ideas };
}

export async function readLibros() {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items']);
  const books = await listLibros(deps);
  return { books, photos: await loadPhotoMap(books) };
}

/** How far ahead Regalos lists occasions (the warning itself starts 30 days before). */
const OCCASIONS_WINDOW_DAYS = 90;

export async function readRegalos() {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items', 'people']);
  const today = madridToday();
  const [{ people, unassigned }, upcoming] = await Promise.all([listRegalos(deps), deps.people.upcomingDates(today, OCCASIONS_WINDOW_DAYS)]);
  const gifts = people.flatMap((g) => g.items);
  return {
    people,
    unassigned,
    occasions: occasionsWithGifts(upcoming, gifts),
    photos: await loadPhotoMap(unassigned),
    today,
  };
}

export async function readSinClasificar(area: AreaFilter) {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items', 'people']);
  const [items, people] = await Promise.all([listSinClasificar(deps, area), deps.people.listPeople()]);
  return { items, people, photos: await loadPhotoMap(items), today: madridToday() };
}

export async function readPapelera() {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items', 'people']);
  const [items, people] = await Promise.all([listPapelera(deps), deps.people.listPeople()]);
  return { items, people, today: madridToday() };
}

/** Biblioteca: how many items each list holds. */
export async function readListCounts() {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items']);
  const [ideas, notas, compras, regalos, libros, enlaces, candidaturas, decisiones, documentos, lugares, videos] = await Promise.all([
    listByType(deps, 'idea'),
    listByType(deps, 'nota'),
    listByType(deps, 'compra'),
    listByType(deps, 'regalo'),
    listLibros(deps),
    listByType(deps, 'enlace'),
    listByType(deps, 'candidatura'),
    listByType(deps, 'decision'),
    listByType(deps, 'documento'),
    listByType(deps, 'lugar'),
    listByType(deps, 'video'),
  ]);
  return {
    ideas: ideas.length,
    notas: notas.length,
    enlaces: enlaces.length,
    compras: compras.length,
    regalos: regalos.length,
    candidaturas: candidaturas.length,
    decisiones: decisiones.length,
    documentos: documentos.length,
    lugares: lugares.length,
    videos: videos.length,
    // Books still to read or being read; the read ones are a record, not a to-do.
    libros: libros.filter((b) => b.readingState !== 'leido').length,
  };
}

// ---------- People ----------

export async function readPersonas() {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['people', 'items']);
  return listPersonas(deps, madridToday(), countPhotos);
}

/** A person's page, or null when there is no such person. */
export async function readPersona(id: string) {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['people', 'items']);
  const today = madridToday();
  const [{ people }, dates, upcoming, given] = await Promise.all([
    listRegalos(deps),
    deps.people.listDates(id),
    deps.people.upcomingDates(today, NEXT_DATE_WINDOW_DAYS),
    deps.items.listItems({ type: 'regalo', needsReview: false, archived: false }),
  ]);
  const group = people.find((g) => g.person.id === id);
  if (!group) return null;
  return {
    group,
    people: people.map((g) => g.person),
    dates,
    upcoming: upcoming.filter((u) => u.person.id === id),
    history: giftHistory(given.filter((g) => g.personId === id)),
    photos: await loadPhotoMap(group.items),
    today,
  };
}

/** Archivo: what was finished or archived, newest first. */
export async function readArchivo() {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items']);
  return listArchivo(deps);
}

/** Revisión semanal: everything the five steps need, read once. */
export async function readRevision() {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items']);
  const now = new Date();
  const tz = DEFAULT_TZ;
  const [items, projects] = await Promise.all([deps.items.listItems(), deps.projects!.listProjects()]);
  return { review: buildReview({ items, projects, now, tz }), today: madridToday(), tz };
}

// ---------- Proyectos ----------

export type ProjectCard = { project: Project; summary: ProjectSummary };

/** Proyectos: active, paused and finished cards for the area filter (a project with no area shows in both). */
export async function readProyectos(filter: AreaFilter) {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items']);
  const repo = deps.projects!;
  const [available, projects, items] = await Promise.all([
    repo.available(),
    repo.listProjects(),
    deps.items.listItems({ needsReview: false }),
  ]);
  const cards: ProjectCard[] = projects
    .filter((p) => p.area === null || matchesArea(p.area, filter))
    .map((project) => ({ project, summary: projectSummary(items.filter((i) => i.projectId === project.id)) }));
  return {
    available,
    active: cards.filter((c) => c.project.status === 'activo'),
    paused: cards.filter((c) => c.project.status === 'en_pausa'),
    done: cards.filter((c) => c.project.status === 'terminado'),
  };
}

/** A project's page: its open items by type (in PROJECT_TYPE_ORDER), or null when there is no such project. */
export async function readProyecto(id: string) {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items', 'people']);
  const project = await deps.projects!.getProject(id);
  if (!project) return null;
  const [all, people] = await Promise.all([deps.items.listItems({ needsReview: false }), deps.people.listPeople()]);
  const mine = all.filter((i) => i.projectId === id);
  const open = mine.filter(isOpen);
  const sections = PROJECT_TYPE_ORDER.map((type) => ({ type, items: open.filter((i) => i.type === type) })).filter(
    (s) => s.items.length > 0,
  );
  return { project, sections, summary: projectSummary(mine), people, photos: await loadPhotoMap(open), today: madridToday() };
}

/** Every project (for the edit sheet's selector); empty before 0014. */
export async function readProjectList() {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items']);
  return deps.projects!.listProjects();
}

// ---------- Calendar, Hoy, Semana ----------

/**
 * Google Calendar events of [from, to) (ISO instants) and the "Tareas" calendar id, or the
 * failure as data (an error object would not keep its kind across the cache boundary).
 */
export async function readEvents(
  from: string,
  to: string,
): Promise<{ events: CalendarEvent[]; tasksCalendarId: string | null; error: null } | { error: SyncErrorCode }> {
  'use cache: private';
  cacheLife('calendar');
  const user = await requireUser();
  tagUserData(user.id, ['calendar']);
  try {
    const gw = await calendarGatewayFor(user.id);
    const [events, tasksCalendarId] = await Promise.all([
      gw.listEvents({ from: new Date(from), to: new Date(to) }),
      // Only to mark tasks; the agenda still shows if this lookup fails.
      gw.ensureCalendar('Tareas').catch(() => null),
    ]);
    return { events, tasksCalendarId, error: null };
  } catch (err) {
    return { error: toSyncError(err) };
  }
}

async function sessionSettings() {
  const [user, client] = await Promise.all([requireUser(), createClient()]);
  const { settings } = await loadSettingsOrDefaults(createSettingsRepo(client, user.id));
  return { user, client, settings };
}

/** Hoy's digest, without waiting on the AI (`headlinePrompt` set when the line is still to come). */
export async function readHoy() {
  'use cache: private';
  // It shows today's citas: the calendar's shorter lifetime.
  cacheLife('calendar');
  const { user, client, settings } = await sessionSettings();
  tagUserData(user.id, ['items', 'people', 'calendar', 'settings']);
  const now = new Date();
  const date = toMadrid(now, settings.tz).date;
  const { digest, headlinePrompt } = await buildDigestDeferred({ client, userId: user.id, date, now, settings });
  return { digest, headlinePrompt, settings };
}

/** "Para hoy": what the brain would bring back right now (a few, urgent first), for the top of Hoy. */
export async function readParaHoy() {
  'use cache: private';
  cacheLife('userData');
  const { user, client, settings } = await sessionSettings();
  tagUserData(user.id, ['items', 'people']);
  const now = new Date();
  const today = toMadrid(now, settings.tz).date;
  const [items, upcoming, relations] = await Promise.all([
    createSupabaseItemsRepo(client).listItems(),
    createSupabasePeopleRepo(client).upcomingDates(today, DATE_WINDOW_DAYS),
    createSupabaseRelationsRepo(client).listAll().catch(() => []),
  ]);
  // `sent: []`: the block shows what is pending, also what a Telegram notice already mentioned.
  return pickForToday(findCandidates({ now, tz: settings.tz, items, upcoming, sent: [], relations, muted: settings.mutedKinds }));
}

/** Hoy's "elegir" blocks: the day's priority, the short tasks and the list to choose from (the area filter applies to the last two). */
export async function readHoyPicks(area: AreaFilter) {
  'use cache: private';
  cacheLife('userData');
  const { user, client, settings } = await sessionSettings();
  tagUserData(user.id, ['items']);
  const today = toMadrid(new Date(), settings.tz).date;
  return hoyPicks({ items: await createSupabaseItemsRepo(client).listItems(), today, area });
}

/** The week of `w` (any day of it; default this week), without waiting on the AI. */
export async function readSemana(w: string | undefined) {
  'use cache: private';
  cacheLife('calendar');
  const { user, client, settings } = await sessionSettings();
  tagUserData(user.id, ['items', 'people', 'calendar', 'settings']);
  const now = new Date();
  const today = toMadrid(now, settings.tz).date;
  const weekStart = parseWeekParam(w, today);
  const { week, headlinePrompt } = await buildWeekDigestDeferred({
    client,
    userId: user.id,
    weekStart,
    now,
    settings,
    headline: weekHeadlineMode(weekStart, today, settings.weeklyDigest),
  });
  return { week, headlinePrompt, settings, thisWeek: weekRange(today).start };
}

/** Ajustes: digest hour and weekly summary. */
export async function readSettings() {
  'use cache: private';
  cacheLife('userData');
  const [user, client] = await Promise.all([requireUser(), createClient()]);
  tagUserData(user.id, ['settings']);
  return createSettingsRepo(client, user.id).get();
}

// ---------- Colecciones guardadas (0018) ----------

export async function readColecciones() {
  'use cache: private';
  cacheLife('userData');
  const { userId } = await sessionDeps();
  tagUserData(userId, ['items']);
  const repo = createSupabaseCollectionsRepo(await createClient());
  const [available, collections] = await Promise.all([repo.available(), repo.list()]);
  return { available, collections };
}

export async function readColeccion(id: string) {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items', 'people']);
  const client = await createClient();
  const collection = await createSupabaseCollectionsRepo(client).get(id);
  if (!collection) return null;
  const items = await collectionItems({ search: createSupabaseSearch(client), items: deps.items }, collection);
  const [people, photos] = await Promise.all([deps.people.listPeople(), loadPhotoMap(items)]);
  return { collection, view: groupCollection(items), people, photos, today: madridToday() };
}

/** Decisiones, Documentos, Lugares: every one of the type that is not archived, closed ones too. */
export async function readTypeAll(type: ItemType) {
  'use cache: private';
  cacheLife('userData');
  const { userId, deps } = await sessionDeps();
  tagUserData(userId, ['items']);
  const items = await deps.items.listItems({ type, archived: false, needsReview: false });
  return { items, photos: await loadPhotoMap(items), today: madridToday() };
}

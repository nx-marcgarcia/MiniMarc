'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { deleteItem, moveItem, toggleDone, undoDelete } from '@/app/actions/items';
import { retryVideo } from '@/app/actions/videos';
import { PlayIcon } from '@/components/icons';
import { ItemSheet } from '@/components/items/ItemSheet';
import { LargeTitle, Toast, type ToastProps } from '@/components/ui';
import type { MovePatch } from '@/lib/actions/items';
import { settle, type ActionResult } from '@/lib/actions/result';
import type { Item } from '@/lib/db/types';
import type { PhotoMap } from '@/lib/photos/view';
import { VIDEO_SOURCE_LABEL, type VideoSource } from '@/lib/videos/url';
import { categoriesIn, filterVideos, tagsIn, videoCategory, videoSource, type VideoFilter } from '@/lib/videos/view';

type ToastState = NonNullable<ToastProps['toast']>;

const OFFLINE = 'No se ha podido guardar. Revisa la conexión e inténtalo de nuevo.';
const SOURCES: VideoSource[] = ['instagram', 'youtube'];

export type VideosScreenProps = {
  items: Item[];
  photos: PhotoMap;
  /** The fixed categories plus Marc's, in order. */
  categories: string[];
  /** `/videos?item=<id>` (Telegram's «Abrir la ficha»): opens that video's sheet. */
  openId?: string;
};

/**
 * Vídeos: a list of cards (small 9:16 cover, title, the start of the summary, category · source ·
 * author and tags), newest first, with search, category chips, source and tags. A
 * video being processed says so on its card. Tapping one opens its sheet: the summary, the recipe,
 * the player and the transcript, plus the usual edit (title, category, tags, Mover a…).
 */
export function VideosScreen({ items, photos, categories, openId }: VideosScreenProps) {
  const router = useRouter();
  const [filter, setFilter] = useState<VideoFilter>({ category: null, source: null, tag: null, query: '' });
  const [openId_, setOpenId] = useState<string | null>(() => (items.some((i) => i.id === openId) ? openId! : null));
  // The fresh copy after a refresh (a retried video comes back processed).
  const openItem = openId_ ? (items.find((i) => i.id === openId_) ?? null) : null;
  const [sheetOpen, setSheetOpen] = useState(openItem !== null);
  const [gone, setGone] = useState<string[]>([]);
  const [retrying, setRetrying] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastId = useRef(0);

  const live = items.filter((i) => !gone.includes(i.id));
  const shown = filterVideos(live, filter);
  const cats = categoriesIn(live, categories);
  const tags = tagsIn(live);
  const sources = SOURCES.filter((s) => live.some((i) => i.data.source === s));
  const set = (patch: Partial<VideoFilter>) => setFilter((f) => ({ ...f, ...patch }));

  function showToast(message: string, undo?: () => Promise<ActionResult<unknown>>, undoneId?: string) {
    toastId.current += 1;
    setToast({
      id: toastId.current,
      message,
      actionLabel: undo ? 'Deshacer' : undefined,
      onAction: undo
        ? () =>
            void (async () => {
              const back = await settle(undo, OFFLINE);
              if (back.ok && undoneId) setGone((g) => g.filter((id) => id !== undoneId));
              if (!back.ok) showToast(back.error);
              router.refresh();
            })()
        : undefined,
    });
  }

  function open(item: Item) {
    setOpenId(item.id);
    setSheetOpen(true);
  }

  async function run(action: () => Promise<ActionResult<unknown>>, message: string | null) {
    const r = await settle(action, OFFLINE);
    if (!r.ok) return showToast(r.error);
    if (message) showToast(message);
    router.refresh();
  }

  async function save(item: Item, patch: MovePatch): Promise<ActionResult<unknown>> {
    const r = await settle(() => moveItem(item.id, patch), OFFLINE);
    if (r.ok) router.refresh();
    return r;
  }

  async function remove(item: Item) {
    setSheetOpen(false);
    setGone((g) => [...g, item.id]);
    const r = await settle(() => deleteItem(item.id), OFFLINE);
    if (!r.ok) {
      setGone((g) => g.filter((id) => id !== item.id));
      return showToast(r.error);
    }
    showToast('Eliminado', () => undoDelete(item.id), item.id);
  }

  async function retry(item: Item) {
    setRetrying(true);
    const r = await settle(() => retryVideo(item.id), OFFLINE);
    setRetrying(false);
    if (!r.ok) return showToast(r.error);
    setSheetOpen(false);
    showToast('Lo vuelvo a procesar');
    router.refresh();
  }

  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const sourceLabel = (item: Item) => {
    const s = videoSource(item);
    return s ? VIDEO_SOURCE_LABEL[s] : null;
  };
  const authorLabel = (item: Item) => {
    const a = str(item.data.author);
    return a && videoSource(item) === 'instagram' && !a.startsWith('@') ? `@${a}` : a;
  };
  const status = (item: Item) => (item.data.processing === 'pendiente' ? 'Procesando…' : item.data.processing === 'error' ? 'No se pudo procesar' : null);

  return (
    <>
      <LargeTitle title="Vídeos">
        <div className="app-videos__search">
          <input
            className="app-input"
            type="search"
            placeholder="Buscar en vídeos…"
            aria-label="Buscar en vídeos"
            value={filter.query}
            onChange={(e) => set({ query: e.target.value })}
          />
        </div>

        {(cats.length > 1 || sources.length > 1 || tags.length > 1) && (
          <div className="app-chips app-videos__filters">
            {cats.length > 1 && (
              <>
                <button type="button" className="app-chip" aria-pressed={filter.category === null} onClick={() => set({ category: null })}>
                  Todas
                </button>
                {cats.map((c) => (
                  <button key={c.value} type="button" className="app-chip" aria-pressed={filter.category === c.value} onClick={() => set({ category: filter.category === c.value ? null : c.value })}>
                    {c.value}
                  </button>
                ))}
              </>
            )}
            {sources.length > 1 &&
              sources.map((s) => (
                <button key={s} type="button" className="app-chip" aria-pressed={filter.source === s} onClick={() => set({ source: filter.source === s ? null : s })}>
                  {VIDEO_SOURCE_LABEL[s]}
                </button>
              ))}
            {tags.length > 1 && (
              <select className="app-chip" aria-label="Etiqueta" value={filter.tag ?? ''} onChange={(e) => set({ tag: e.target.value || null })}>
                <option value="">Todas las etiquetas</option>
                {tags.map((t) => (
                  <option key={t} value={t}>
                    #{t}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {shown.length > 0 ? (
          <ul className="app-videos__list">
            {shown.map((item) => {
              const cover = photos[item.id]?.[0]?.url;
              const note = status(item);
              const summary = str(item.data.summary);
              const meta = [videoCategory(item), sourceLabel(item), authorLabel(item)].filter(Boolean).join(' · ');
              return (
                <li key={item.id}>
                  <button type="button" className="app-videos__card ui-glass" onClick={() => open(item)}>
                    <span className="app-videos__cover">
                      {cover ? (
                        // eslint-disable-next-line @next/next/no-img-element -- signed URL of a private photo, no optimizer
                        <img src={cover} alt="" loading="lazy" decoding="async" />
                      ) : (
                        <span className="app-videos__placeholder" aria-hidden>
                          <PlayIcon />
                        </span>
                      )}
                    </span>
                    <span className="app-videos__body">
                      <span className="app-videos__title">{item.title}</span>
                      {summary && !note && <span className="app-videos__summary">{summary}</span>}
                      {note && <span className={`app-videos__badge${item.data.processing === 'error' ? ' app-videos__badge--error' : ''}`}>{note}</span>}
                      {meta && <span className="app-videos__meta">{meta}</span>}
                      {item.tags.length > 0 && <span className="app-videos__tags">{item.tags.map((t) => `#${t}`).join(' ')}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="app-empty">
            {live.length === 0
              ? 'Comparte un reel de Instagram o un Short de YouTube con el bot de Telegram (o pégalo en la barra) y aquí tendrás su resumen, la receta y la transcripción.'
              : 'Ningún vídeo coincide con lo que buscas.'}
          </p>
        )}
      </LargeTitle>

      {openItem && (
        <ItemSheet
          open={sheetOpen}
          mode={{ kind: 'edit', item: openItem }}
          people={[]}
          photos={photos[openItem.id]}
          videoCategories={categories}
          onRetryVideo={(item) => void retry(item)}
          retryingVideo={retrying}
          onClose={() => setSheetOpen(false)}
          onCreate={async () => ({ ok: false, error: 'No disponible' })}
          onSave={save}
          onComplete={(item) => {
            setSheetOpen(false);
            void run(() => toggleDone(item.id), item.status === 'probado' ? 'Vuelve a guardado' : 'Marcado como probado');
          }}
          onArchive={(item) => {
            setSheetOpen(false);
            setGone((g) => [...g, item.id]);
            void run(() => moveItem(item.id, { archived: true }), 'Archivado');
          }}
          onDelete={(item) => void remove(item)}
        />
      )}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}

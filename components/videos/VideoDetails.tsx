'use client';

import { useState } from 'react';
import { PlayIcon } from '@/components/icons';
import { InsetList } from '@/components/ui';
import type { Item } from '@/lib/db/types';
import { VIDEO_SOURCE_LABEL } from '@/lib/videos/url';
import { embedUrl, videoCategory, videoSource } from '@/lib/videos/view';

const strs = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && s.trim() !== '') : []);
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

export type VideoDetailsProps = {
  item: Item;
  /** The fixed ones plus Marc's; the select submits `category` with the sheet's form. */
  categories: string[];
  /** The cover (the item's first photo), shown until the player is opened. */
  cover?: string;
  onRetry?: (item: Item) => void;
  retrying?: boolean;
};

/**
 * A video inside its sheet: a compact header (small cover that opens the player in place, who,
 * where from, category, link), then the summary (so the video need not be watched), ingredients
 * and steps, and the transcript folded at the end. While it is being processed, or when it
 * failed, it says so and offers «Reintentar».
 */
export function VideoDetails({ item, categories, cover, onRetry, retrying }: VideoDetailsProps) {
  const [playing, setPlaying] = useState(false);
  const d = item.data;
  const src = embedUrl(item.link);
  const source = videoSource(item);
  const category = videoCategory(item);
  const author = str(d.author);
  const summary = str(d.summary);
  const ingredients = d.isRecipe ? strs(d.ingredients) : [];
  const steps = strs(d.steps);
  const transcript = str(d.transcript);
  const state = d.processing;
  const secs = typeof d.durationSec === 'number' ? d.durationSec : null;
  const duration = secs != null && secs > 0 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : null;
  const options = category && !categories.includes(category) ? [...categories, category] : categories;

  return (
    <>
      <div className="app-video">
        {playing && src ? (
          <iframe
            className="app-video__player"
            src={`${src}${src.includes('youtube') ? '?autoplay=1' : ''}`}
            title={`Vídeo: ${item.title}`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <button type="button" className="app-video__cover" disabled={!src} onClick={() => setPlaying(true)} aria-label="Ver el vídeo">
            {cover ? (
              // eslint-disable-next-line @next/next/no-img-element -- signed URL of a private photo, no optimizer
              <img src={cover} alt="" decoding="async" />
            ) : null}
            {src && (
              <span className="app-video__play" aria-hidden>
                <PlayIcon />
              </span>
            )}
          </button>
        )}
        <div className="app-video__info">
          {author && <span className="app-video__author">{author.startsWith('@') || source !== 'instagram' ? author : `@${author}`}</span>}
          <span className="app-video__meta">{[source && VIDEO_SOURCE_LABEL[source], category, duration].filter(Boolean).join(' · ')}</span>
          {item.tags.length > 0 && <span className="app-video__tags">{item.tags.map((t) => `#${t}`).join(' ')}</span>}
          <span className="app-video__actions">
            {src && (
              <button type="button" className="app-btn app-btn--tint" onClick={() => setPlaying((p) => !p)}>
                {playing ? 'Ocultar el vídeo' : 'Ver aquí'}
              </button>
            )}
            {item.link && (
              <a className="app-btn app-btn--ghost" href={item.link} target="_blank" rel="noopener noreferrer">
                Abrir el original ↗
              </a>
            )}
          </span>
        </div>
      </div>

      {(state === 'pendiente' || state === 'error') && (
        <InsetList footer={state === 'error' ? (str(d.processingError) ?? 'No se ha podido procesar') : 'La IA lo está viendo. En un minuto tendrás aquí el resumen.'}>
          <div className="ui-row app-video__status">
            <span>{state === 'error' ? 'No se pudo procesar' : 'Procesando…'}</span>
            {onRetry && state === 'error' && (
              <button type="button" className="app-btn app-btn--tint" disabled={retrying} onClick={() => onRetry(item)}>
                {retrying ? 'Reintentando…' : 'Reintentar'}
              </button>
            )}
          </div>
        </InsetList>
      )}

      {summary && (
        <InsetList header="Resumen">
          <p className="app-video__text">{summary}</p>
        </InsetList>
      )}

      {ingredients.length > 0 && (
        <InsetList header="Ingredientes">
          <ul className="app-video__list">
            {ingredients.map((x, n) => (
              <li key={n}>{x}</li>
            ))}
          </ul>
        </InsetList>
      )}

      {steps.length > 0 && (
        <InsetList header="Pasos">
          <ol className="app-video__list app-video__list--steps">
            {steps.map((x, n) => (
              <li key={n}>{x}</li>
            ))}
          </ol>
        </InsetList>
      )}

      <InsetList>
        <label className="app-field">
          <span>Categoría</span>
          <select className="app-input" name="category" defaultValue={category ?? ''}>
            <option value="">Sin categoría</option>
            {options.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </InsetList>

      {transcript && (
        <InsetList>
          <details className="app-video__transcript">
            <summary>Transcripción completa</summary>
            <p className="app-video__text">{transcript}</p>
          </details>
        </InsetList>
      )}
    </>
  );
}

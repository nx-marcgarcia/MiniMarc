'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { saveVideoCategories } from '@/app/actions/videos';
import { InsetList, Row } from '@/components/ui';
import { settle } from '@/lib/actions/result';
import { VIDEO_CATEGORIES } from '@/lib/videos/url';

export type VideosSectionProps = {
  /** Marc's own categories; null while loading. */
  extra: string[] | null;
};

const FOOTER = 'La IA pone cada vídeo en una de estas categorías; si no encaja en ninguna, en «Otros».';

/** Ajustes → Vídeos: the fixed categories, and the ones Marc adds (or removes). */
export function VideosSection({ extra }: VideosSectionProps) {
  const [list, setList] = useState<string[] | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const shown = list ?? extra ?? [];

  function save(next: string[]) {
    const previous = shown;
    setList(next);
    setError(null);
    startTransition(async () => {
      const r = await settle(() => saveVideoCategories(next), 'No se ha podido guardar. Revisa la conexión e inténtalo de nuevo.');
      if (!r.ok) {
        setList(previous);
        setError(r.error);
      }
    });
  }

  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    const taken = [...VIDEO_CATEGORIES, ...shown].some((c) => c.toLowerCase() === clean.toLowerCase());
    if (taken) return setError('Esa categoría ya está.');
    setName('');
    save([...shown, clean]);
  }

  return (
    <InsetList header="Vídeos" footer={error ?? FOOTER}>
      <Row title="Categorías fijas" subtitle={VIDEO_CATEGORIES.join(', ')} />
      {shown.map((c) => (
        <Row
          key={c}
          title={c}
          trailing={
            <button type="button" className="app-btn app-btn--danger" aria-label={`Quitar la categoría «${c}»`} disabled={pending} onClick={() => save(shown.filter((x) => x !== c))}>
              Quitar
            </button>
          }
        />
      ))}
      <form className="ui-row app-videos__add" onSubmit={add}>
        <input className="app-input" placeholder="Nueva categoría (p. ej. Postres)" aria-label="Nueva categoría de vídeos" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} disabled={extra === null} />
        <button type="submit" className="app-btn app-btn--tint" disabled={pending || extra === null || !name.trim()}>
          Añadir
        </button>
      </form>
    </InsetList>
  );
}

'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import { getRelations, relateItems, unrelateItems } from '@/app/actions/relations';
import { search } from '@/app/actions/search';
import { InsetList } from '@/components/ui';
import type { RelationsView } from '@/lib/actions/relations';
import { settle, type ActionResult } from '@/lib/actions/result';
import type { Item } from '@/lib/db/types';
import { TYPE_LABELS } from '@/lib/format';
import { closedLabel } from '@/lib/items/itemTypes';

/** Results shown by «Relacionar con…». */
const PICK_MAX = 8;
/** Typing pause before searching. */
const SEARCH_DELAY_MS = 250;

/** "Idea", "Tarea · Trabajo", "Compra · Comprado". */
export function relationSubtitle(item: Item): string {
  const parts = [TYPE_LABELS[item.type]];
  if (item.area === 'trabajo') parts.push('Trabajo');
  const closed = closedLabel(item);
  if (closed) parts.push(closed);
  return parts.join(' · ');
}

function RelationRow({ item, onOpen, action }: { item: Item; onOpen?: (item: Item) => void; action: { label: string; run: () => void } }) {
  return (
    <div className="ui-row app-press app-relation">
      {onOpen && <button type="button" className="app-press__hit" aria-label={`Abrir «${item.title}»`} onClick={() => onOpen(item)} />}
      <span className="ui-row__body">
        <span className="ui-row__text">
          <span className="ui-row__title">{item.title}</span>
          <span className="ui-row__subtitle">{relationSubtitle(item)}</span>
        </span>
        <span className="ui-row__trailing">
          <button type="button" className="app-btn app-btn--ghost" aria-label={`${action.label} «${item.title}»`} onClick={action.run}>
            {action.label}
          </button>
        </span>
      </span>
    </div>
  );
}

/**
 * «Relacionado» and «Dónde se menciona» in the sheet of a saved item (0015). Loads itself when
 * shown; without the migration (or if reading fails) it renders nothing. `onOpen` opens a
 * related item in the same sheet; without it the rows only show.
 */
export function ItemRelations({ item, onOpen }: { item: Item; onOpen?: (item: Item) => void }) {
  const [view, setView] = useState<RelationsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Item[]>([]);
  const [, startTransition] = useTransition();

  const load = useCallback(async () => {
    const r = await settle(() => getRelations(item.id, item.title), '');
    if (r.ok) setView(r.value);
  }, [item.id, item.title]);

  useEffect(() => {
    let alive = true;
    settle(() => getRelations(item.id, item.title), '').then((r) => {
      if (alive && r.ok) setView(r.value);
    });
    return () => {
      alive = false;
    };
  }, [item.id, item.title]);

  const relatedIds = new Set((view?.related ?? []).map((i) => i.id));

  useEffect(() => {
    const q = query.trim();
    if (!picking || q.length < 2) return;
    let alive = true;
    const timer = setTimeout(async () => {
      const r = await settle(() => search(q, false), '');
      if (!alive || !r.ok) return;
      const found = r.value.groups.flatMap((g) => (g.kind === 'items' ? g.items : [])).filter((i) => !i.deletedAt);
      setResults(found);
    }, SEARCH_DELAY_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, picking]);

  if (!view?.available) return null;

  const change = (call: () => Promise<ActionResult<void>>) =>
    startTransition(async () => {
      const r = await settle(call, 'No se ha podido guardar. Revisa la conexión e inténtalo de nuevo.');
      if (!r.ok) return setError(r.error);
      setError(null);
      await load();
    });

  const relate = (other: Item) => {
    setPicking(false);
    setQuery('');
    setResults([]);
    change(() => relateItems(item.id, other.id));
  };

  const candidates = query.trim().length < 2 ? [] : results.filter((i) => i.id !== item.id && !relatedIds.has(i.id)).slice(0, PICK_MAX);

  return (
    <>
      <InsetList header="Relacionado" footer={view.related.length === 0 && !picking ? 'Enlaza lo que va con esto: el enlace que inspiró una idea, la compra para un regalo…' : undefined}>
        {view.related.map((r) => (
          <RelationRow key={r.id} item={r} onOpen={onOpen} action={{ label: 'Quitar', run: () => change(() => unrelateItems(item.id, r.id)) }} />
        ))}
        {picking ? (
          <label className="app-field app-relation__search">
            <input
              className="app-input"
              type="search"
              autoFocus
              placeholder="Buscar qué relacionar"
              aria-label="Buscar qué relacionar"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                // Enter must not submit the sheet's form.
                if (e.key === 'Enter') e.preventDefault();
                if (e.key === 'Escape') setPicking(false);
              }}
            />
          </label>
        ) : (
          <button type="button" className="ui-row app-action" onClick={() => setPicking(true)}>
            Relacionar con…
          </button>
        )}
        {candidates.map((c) => (
          <button key={c.id} type="button" className="ui-row" aria-label={`Relacionar con «${c.title}»`} onClick={() => relate(c)}>
            <span className="ui-row__body">
              <span className="ui-row__text">
                <span className="ui-row__title">{c.title}</span>
                <span className="ui-row__subtitle">{relationSubtitle(c)}</span>
              </span>
            </span>
          </button>
        ))}
      </InsetList>

      {error && (
        <p className="app-form__error" role="alert">
          {error}
        </p>
      )}

      {view.mentions.length > 0 && (
        <InsetList header="Dónde se menciona" footer="Elementos que nombran a este y aún no están relacionados.">
          {view.mentions.map((m) => (
            <RelationRow key={m.id} item={m} onOpen={onOpen} action={{ label: 'Relacionar', run: () => change(() => relateItems(item.id, m.id)) }} />
          ))}
        </InsetList>
      )}
    </>
  );
}

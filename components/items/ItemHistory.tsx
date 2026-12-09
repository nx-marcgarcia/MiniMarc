'use client';

import { useState, useTransition } from 'react';
import { getHistory, restoreHistory } from '@/app/actions/history';
import { InsetList } from '@/components/ui';
import type { HistoryView } from '@/lib/actions/history';
import { settle } from '@/lib/actions/result';
import type { Item } from '@/lib/db/types';
import { ago } from '@/lib/format';
import { canRestore, describeChanges } from '@/lib/history';
import { madridDateTime } from '@/lib/time';

/**
 * «Historial» of a saved item (0019), loaded when asked for. Each change says what moved and can
 * be undone («Volver a antes»), which is how a wrong classification is undone too.
 */
export function ItemHistory({ item, onRestored }: { item: Item; onRestored: () => void }) {
  const [view, setView] = useState<HistoryView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const load = () =>
    startTransition(async () => {
      const r = await settle(() => getHistory(item.id), 'No se ha podido leer el historial.');
      if (r.ok) setView(r.value);
      else setError(r.error);
    });

  const restore = (entryId: string) =>
    startTransition(async () => {
      const r = await settle(() => restoreHistory(entryId), 'No se ha podido deshacer. Revisa la conexión e inténtalo de nuevo.');
      if (!r.ok) return setError(r.error);
      onRestored();
    });

  if (view && !view.available) return null;
  const today = madridDateTime(new Date()).date;

  return (
    <>
      {!view ? (
        <InsetList>
          <button type="button" className="ui-row app-action" disabled={pending} onClick={load}>
            {pending ? 'Cargando…' : 'Ver historial de cambios'}
          </button>
        </InsetList>
      ) : (
        <InsetList header="Historial" footer={view.entries.length === 0 ? 'Sin cambios desde que se guardó (o desde que se activó el historial).' : 'Se guardan 180 días. «Volver a antes» también queda en el historial.'}>
          {view.entries.map((e) => {
            const lines = describeChanges(e.changes, item.type);
            if (lines.length === 0) return null;
            return (
              <div key={e.id} className="ui-row app-history">
                <span className="ui-row__body">
                  <span className="ui-row__text">
                    <span className="ui-row__subtitle">{ago(madridDateTime(new Date(e.at)).date, today)} · {madridDateTime(new Date(e.at)).time}</span>
                    <span className="ui-row__title app-history__lines">{lines.join(' · ')}</span>
                  </span>
                  {canRestore(e) && (
                    <span className="ui-row__trailing">
                      <button type="button" className="app-btn app-btn--ghost" disabled={pending} aria-label={`Volver a antes: ${lines.join(', ')}`} onClick={() => restore(e.id)}>
                        Volver a antes
                      </button>
                    </span>
                  )}
                </span>
              </div>
            );
          })}
        </InsetList>
      )}
      {error && (
        <p className="app-form__error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

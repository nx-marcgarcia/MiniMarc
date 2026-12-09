'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { confirmPlan, planMyDay } from '@/app/actions/plan';
import { InsetList } from '@/components/ui';
import type { PlanView } from '@/lib/actions/plan';
import { settle } from '@/lib/actions/result';
import type { AreaFilter } from '@/lib/area';

const OFFLINE = 'Revisa la conexión e inténtalo de nuevo.';

/**
 * Hoy → «Planificar mi día»: the pending tasks placed in today's free time (no AI). Everything is
 * ticked; Marc unticks what he does not want and «Poner en mi día» gives the rest today's times.
 */
export function PlanDay({ area }: { area: AreaFilter }) {
  const router = useRouter();
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [kept, setKept] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const propose = () =>
    startTransition(async () => {
      setMessage(null);
      const r = await settle(() => planMyDay(area), OFFLINE);
      if (!r.ok) return setError(r.error);
      setError(null);
      setPlan(r.value);
      setKept(new Set(r.value.proposals.map((p) => p.itemId)));
    });

  const confirm = () =>
    startTransition(async () => {
      const choices = (plan?.proposals ?? []).filter((p) => kept.has(p.itemId)).map((p) => ({ itemId: p.itemId, start: p.start }));
      const r = await settle(() => confirmPlan(choices), OFFLINE);
      if (!r.ok) return setError(r.error);
      setPlan(null);
      setMessage(r.value === 1 ? 'Una tarea en tu día.' : `${r.value} tareas en tu día.`);
      router.refresh();
    });

  if (!plan) {
    return (
      <div className="app-plan">
        <button type="button" className="app-btn app-btn--tint" disabled={pending} onClick={propose}>
          {pending ? 'Mirando tu día…' : 'Planificar mi día'}
        </button>
        {message && (
          <p className="app-plan__note" role="status">
            {message}
          </p>
        )}
        {error && (
          <p className="app-form__error" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <InsetList
      header="Plan para hoy"
      footer={[
        plan.proposals.length === 0 ? 'No queda hueco hoy o no hay tareas que colocar.' : 'Lo más urgente primero, en tus huecos libres. Sin duración, cuenta 30 minutos.',
        plan.calendarOk ? '' : 'Google Calendar no responde: no he podido ver tus citas.',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {plan.proposals.map((p) => (
        <label key={p.itemId} className="ui-row app-plan__row">
          <input
            type="checkbox"
            checked={kept.has(p.itemId)}
            onChange={(e) => setKept((s) => {
              const next = new Set(s);
              if (e.target.checked) next.add(p.itemId);
              else next.delete(p.itemId);
              return next;
            })}
          />
          <span className="ui-row__body">
            <span className="ui-row__text">
              <span className="ui-row__title">{p.title}</span>
              <span className="ui-row__subtitle">{p.why} · {p.minutes} min</span>
            </span>
            <span className="ui-row__detail">
              {p.start}–{p.end}
            </span>
          </span>
        </label>
      ))}
      <div className="app-plan__actions">
        {plan.proposals.length > 0 && (
          <button type="button" className="app-btn app-btn--primary" disabled={pending || kept.size === 0} onClick={confirm}>
            Poner en mi día ({kept.size})
          </button>
        )}
        <button type="button" className="app-btn app-btn--ghost" onClick={() => setPlan(null)}>
          {plan.proposals.length > 0 ? 'Ahora no' : 'Cerrar'}
        </button>
      </div>
    </InsetList>
  );
}

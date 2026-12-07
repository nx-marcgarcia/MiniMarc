'use client';

import { useRef, useState, useTransition, type FormEvent } from 'react';
import { askQuestion } from '@/app/actions/ask';
import { InsetList, LargeTitle, Row } from '@/components/ui';
import type { AskResult } from '@/lib/ask/ask';
import { settle } from '@/lib/actions/result';
import { TYPE_LABELS } from '@/lib/format';
import { itemHref } from '@/lib/items/href';
import { closedLabel } from '@/lib/items/itemTypes';

const EXAMPLES = ['¿Qué tengo pendiente relacionado con buscar trabajo?', '¿Qué libros me han recomendado?', '¿Qué ideas tenía para el blog?'];

/**
 * /preguntar: one question, one answer from Marc's items, with the items it used. Nothing of
 * Trabajo goes to the AI; nothing is stored.
 */
export function AskScreen() {
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState<{ question: string; result: AskResult } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);

  function ask(e?: FormEvent) {
    e?.preventDefault();
    const q = question.trim();
    if (!q || inFlight.current) return;
    inFlight.current = true;
    setError(null);
    startTransition(async () => {
      const r = await settle(() => askQuestion(q), 'No he podido responder ahora. Revisa la conexión e inténtalo de nuevo.');
      inFlight.current = false;
      if (r.ok) setAsked({ question: q, result: r.value });
      else setError(r.error);
    });
  }

  return (
    <LargeTitle title="Pregúntale a mi cerebro">
      <form onSubmit={ask} className="app-form app-ask">
        <InsetList footer="Responde solo con lo que tienes guardado y te dice de dónde lo saca. Pasa por la IA; lo de Trabajo nunca se usa.">
          <textarea
            className="app-input app-input--notes"
            aria-label="Tu pregunta"
            placeholder={EXAMPLES[0]}
            rows={3}
            maxLength={500}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) ask(e);
            }}
          />
        </InsetList>
        <div className="app-ask__actions">
          <button type="submit" className="app-btn app-btn--primary" disabled={pending || !question.trim()}>
            {pending ? 'Pensando…' : 'Preguntar'}
          </button>
        </div>
      </form>

      {error && (
        <p className="app-form__error" role="alert">
          {error}
        </p>
      )}

      {!asked && !pending && (
        <InsetList header="Por ejemplo">
          {EXAMPLES.map((ex) => (
            <Row key={ex} title={ex} onClick={() => setQuestion(ex)} />
          ))}
        </InsetList>
      )}

      {asked && (
        <section aria-live="polite">
          <InsetList header={asked.question}>
            <p className={asked.result.found ? 'app-ask__answer' : 'app-ask__answer app-ask__answer--none'}>{asked.result.answer}</p>
          </InsetList>
          {asked.result.sources.length > 0 && (
            <InsetList header="De dónde lo saco">
              {asked.result.sources.map((i) => {
                const closed = closedLabel(i);
                return <Row key={i.id} href={itemHref(i)} title={i.title} subtitle={closed ? `${TYPE_LABELS[i.type]} · ${closed}` : TYPE_LABELS[i.type]} />;
              })}
            </InsetList>
          )}
        </section>
      )}
    </LargeTitle>
  );
}

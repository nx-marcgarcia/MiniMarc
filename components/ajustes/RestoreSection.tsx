'use client';

import { useRouter } from 'next/navigation';
import { useState, type ChangeEvent } from 'react';
import { restoreChunk, restorePreview, restoreRelationPairs } from '@/app/actions/restore';
import { uploadItemPhotos } from '@/components/items/ItemPhotos';
import { InsetList } from '@/components/ui';
import { settle } from '@/lib/actions/result';
import { parseBackup, planRestore, type Backup, type RestorePlan } from '@/lib/restore/backup';

/** Items per request (mirrors RESTORE_CHUNK on the server; this file cannot import it). */
const CHUNK = 40;
const OFFLINE = 'Revisa la conexión e inténtalo de nuevo.';

type State =
  | { step: 'idle' }
  | { step: 'reading' }
  | { step: 'preview'; backup: Backup; plan: RestorePlan }
  | { step: 'restoring'; done: number; total: number }
  | { step: 'done'; restored: number; failed: number; photos: number; relations: number };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function fileFromBase64(path: string, f: { mimeType: string; data: string }): File {
  const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
  return new File([bytes], path.split('/').pop() ?? 'foto', { type: f.mimeType });
}

/**
 * Ajustes → «Restaurar una copia»: read a copy, say what it holds and what is missing (which is
 * also the test that the copy is good), and bring back only what is missing. Nothing in the app
 * is overwritten.
 */
export function RestoreSection() {
  const router = useRouter();
  const [state, setState] = useState<State>({ step: 'idle' });
  const [error, setError] = useState<string | null>(null);

  async function read(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setState({ step: 'reading' });
    let backup: Backup;
    try {
      backup = parseBackup(JSON.parse(await file.text()));
    } catch (err) {
      setState({ step: 'idle' });
      return setError(err instanceof Error && err.message.includes('Mi cerebro') ? err.message : 'Ese archivo no es una copia de Mi cerebro.');
    }
    const r = await settle(() => restorePreview(backup.items.map((i) => i.id)), OFFLINE);
    if (!r.ok) {
      setState({ step: 'idle' });
      return setError(r.error);
    }
    setState({ step: 'preview', backup, plan: planRestore(backup, new Set(r.value)) });
  }

  async function restore(backup: Backup, plan: RestorePlan) {
    const total = plan.missing.length;
    let restored: string[] = [];
    let failed = 0;
    for (let i = 0; i < total; i += CHUNK) {
      setState({ step: 'restoring', done: i, total });
      const r = await settle(() => restoreChunk(plan.missing.slice(i, i + CHUNK)), OFFLINE);
      if (!r.ok) {
        failed += Math.min(CHUNK, total - i);
        continue;
      }
      restored = [...restored, ...r.value.restored];
      failed += r.value.failed;
    }
    const back = new Set(restored);
    let photos = 0;
    for (const p of plan.photos.filter((x) => back.has(x.itemId))) {
      const failure = await uploadItemPhotos(p.itemId, [fileFromBase64(p.path, backup.photoFiles[p.path])]);
      if (!failure) photos++;
    }
    const rel = plan.relations.length ? await settle(() => restoreRelationPairs(plan.relations), OFFLINE) : null;
    setState({ step: 'done', restored: restored.length, failed, photos, relations: rel?.ok ? rel.value : 0 });
    router.refresh();
  }

  return (
    <InsetList header="Restaurar una copia" footer="Solo recupera lo que falta, con su fecha original. Nunca cambia ni borra lo que ya tienes. Lo que estaba en la papelera de la copia no se recupera.">
      {state.step === 'idle' || state.step === 'reading' ? (
        <label className="ui-row app-action app-restore__pick">
          {state.step === 'reading' ? 'Leyendo la copia…' : 'Elegir una copia (.json)…'}
          <input type="file" accept="application/json,.json" className="ui-visually-hidden" onChange={read} disabled={state.step === 'reading'} />
        </label>
      ) : null}

      {state.step === 'preview' && (
        <div className="app-restore">
          <p>
            Copia{state.backup.exportedAt ? ` del ${new Date(state.backup.exportedAt).toLocaleDateString('es-ES')}` : ''}: {plural(state.backup.items.length, 'elemento', 'elementos')}.
          </p>
          {state.plan.missing.length === 0 ? (
            <p className="app-restore__ok">Todo lo que tiene la copia ya está en la app. La copia está completa.</p>
          ) : (
            <>
              <p>
                {plural(state.plan.present, 'ya está', 'ya están')} en la app. <strong>Faltan {state.plan.missing.length}</strong>
                {state.plan.photos.length ? `, con ${plural(state.plan.photos.length, 'foto', 'fotos')}` : ''}.
              </p>
              <ul className="app-restore__list">
                {state.plan.missing.slice(0, 8).map((i) => (
                  <li key={i.id}>{i.title}</li>
                ))}
                {state.plan.missing.length > 8 && <li>y {state.plan.missing.length - 8} más</li>}
              </ul>
              {state.plan.photosWithoutImage > 0 && (
                <p className="app-restore__warn">{plural(state.plan.photosWithoutImage, 'foto no viene', 'fotos no vienen')} en esta copia: usa la «Copia completa (con fotos)».</p>
              )}
            </>
          )}
          {(state.backup.invalid > 0 || state.backup.deleted > 0) && (
            <p className="app-restore__warn">
              {[state.backup.invalid > 0 && `${plural(state.backup.invalid, 'elemento no se entiende', 'elementos no se entienden')}`, state.backup.deleted > 0 && `${plural(state.backup.deleted, 'estaba', 'estaban')} en la papelera`].filter(Boolean).join(' · ')}: no se recuperan.
            </p>
          )}
          <div className="app-actions">
            {state.plan.missing.length > 0 && (
              <button type="button" className="app-btn app-btn--primary" onClick={() => void restore(state.backup, state.plan)}>
                Recuperar {state.plan.missing.length}
              </button>
            )}
            <button type="button" className="app-btn app-btn--ghost" onClick={() => setState({ step: 'idle' })}>
              {state.plan.missing.length > 0 ? 'Cancelar' : 'Cerrar'}
            </button>
          </div>
        </div>
      )}

      {state.step === 'restoring' && (
        <p className="app-restore" role="status">
          Recuperando… {state.done} de {state.total}
        </p>
      )}

      {state.step === 'done' && (
        <div className="app-restore" role="status">
          <p className="app-restore__ok">
            Recuperados {plural(state.restored, 'elemento', 'elementos')}
            {state.photos ? `, ${plural(state.photos, 'foto', 'fotos')}` : ''}
            {state.relations ? ` y ${plural(state.relations, 'relación', 'relaciones')}` : ''}.
          </p>
          {state.failed > 0 && <p className="app-restore__warn">{plural(state.failed, 'no se ha podido recuperar', 'no se han podido recuperar')}. Puedes volver a intentarlo con la misma copia: lo ya recuperado no se repite.</p>}
          <button type="button" className="app-btn app-btn--ghost" onClick={() => setState({ step: 'idle' })}>
            Cerrar
          </button>
        </div>
      )}

      {error && (
        <p className="app-form__error" role="alert">
          {error}
        </p>
      )}
    </InsetList>
  );
}

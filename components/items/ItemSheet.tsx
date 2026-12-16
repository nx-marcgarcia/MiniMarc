'use client';

import { VideoDetails } from '@/components/videos/VideoDetails';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition, type FormEvent, type TransitionStartFunction } from 'react';
import { createStore } from '@/app/actions/captureFollowUp';
import { ideaToProject } from '@/app/actions/projects';
import { LinkPreviewCard } from '@/components/links/LinkPreviewCard';
import { LinkText } from '@/components/links/LinkText';
import { InsetList, Segmented, Sheet } from '@/components/ui';
import { editPatchFromForm, newItemFormError } from '@/lib/actions/forms';
import type { MovePatch } from '@/lib/actions/items';
import { settle, type ActionResult } from '@/lib/actions/result';
import type { Area, Item, ItemType, Person } from '@/lib/db/types';
import { itemMetaLine, originalText } from '@/lib/format';
import { ITEM_TYPES } from '@/lib/items/itemTypes';
import type { PhotoView } from '@/lib/photos/view';
import { REPEAT_LABELS, REPEATS } from '@/lib/recurrence';
import { parseSubtasks, type Subtask } from '@/lib/subtasks';
import { madridDateTime } from '@/lib/time';
import { ItemPhotos } from './ItemPhotos';
import { ItemHistory } from './ItemHistory';
import { ItemRelations } from './ItemRelations';
import { SplitCompra } from './SplitCompra';
import { SubtasksEditor } from './SubtasksEditor';
import { useProjectOptions } from './useProjectOptions';
import { useStoreOptions } from './useStoreOptions';

export type NewItemDefaults = { type: ItemType; area?: Area; personId?: string; projectId?: string; label: string };

export type SheetMode = { kind: 'new'; defaults: NewItemDefaults } | { kind: 'edit'; item: Item };

const AREA_OPTIONS = [
  { value: 'personal', label: 'Personal' },
  { value: 'trabajo', label: 'Trabajo' },
] as const;

const TYPE_OPTIONS: { value: ItemType; label: string }[] = [
  { value: 'tarea', label: 'Tareas' },
  { value: 'idea', label: 'Ideas' },
  { value: 'compra', label: 'Compras' },
  { value: 'regalo', label: 'Regalos' },
  { value: 'libro', label: 'Libros' },
  { value: 'enlace', label: 'Enlaces' },
  { value: 'nota', label: 'Notas' },
  { value: 'candidatura', label: 'Candidaturas' },
  { value: 'decision', label: 'Decisiones' },
  { value: 'documento', label: 'Documentos' },
  { value: 'lugar', label: 'Lugares' },
  { value: 'video', label: 'Vídeos' },
];

/** An own field of the item as the input's default value ("" when it has none). */
const subtasksOf = (item: Item | null): Subtask[] => parseSubtasks(JSON.stringify(item?.data.subtasks ?? []));

const own = (item: Item | null, key: string) => {
  const v = item?.data[key];
  return typeof v === 'string' || typeof v === 'number' ? String(v) : '';
};

export type ItemSheetProps = {
  open: boolean;
  mode: SheetMode;
  people: Person[];
  /** The edited item's photos (signed URLs from the server). */
  photos?: PhotoView[];
  /** Sin clasificar: saving files the item (clears needsReview). */
  reviewMode?: boolean;
  onClose: () => void;
  /** Must not throw; on `ok: false` the sheet stays open with the typed text and shows `error`. */
  onCreate: (fd: FormData) => Promise<ActionResult<unknown>>;
  onSave: (item: Item, patch: MovePatch) => Promise<ActionResult<unknown>>;
  onComplete: (item: Item) => void;
  onArchive: (item: Item) => void;
  onDelete: (item: Item) => void;
  /** Vídeos: the categories for the select, and «Reintentar» for one that failed or is stuck. */
  videoCategories?: string[];
  onRetryVideo?: (item: Item) => void;
  retryingVideo?: boolean;
};

const FORM_ID = 'item-sheet-form';
/** Value of the "Tienda" select's "Nueva tienda…" option: the store is created when the sheet is saved. */
const NEW_STORE = '__nueva__';

/** Add or edit an item. Also the non-gesture way to complete, archive or delete (reduced motion, keyboard). */
export function ItemSheet(props: ItemSheetProps) {
  const { open, mode } = props;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // The item whose "Separar en productos" view is showing (closing the sheet leaves it).
  const [splitting, setSplitting] = useState<string | null>(null);
  // Related items opened from «Relacionado», on top of the one the sheet was opened with.
  // Reset on close; a different item opened from the list starts with an empty trail.
  const [trail, setTrail] = useState<{ from: string; items: Item[] }>({ from: '', items: [] });
  const base = mode.kind === 'edit' ? mode.item : null;
  const nested = base && trail.from === base.id ? trail.items : [];
  const editing = nested.at(-1) ?? base;
  const isNested = nested.length > 0;
  const split = editing !== null && splitting === editing.id;
  const title = split ? 'Separar en productos' : editing ? (props.reviewMode && !isNested ? 'Clasificar' : 'Editar') : mode.kind === 'new' ? mode.defaults.label : '';
  const onClose = () => {
    setSplitting(null);
    setTrail({ from: '', items: [] });
    props.onClose();
  };
  const openRelated = base ? (item: Item) => setTrail({ from: base.id, items: [...nested, item] }) : undefined;
  const back = () => setTrail((t) => ({ ...t, items: t.items.slice(0, -1) }));

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      leading={
        split ? (
          <button type="button" className="ui-bar-button" onClick={() => setSplitting(null)}>
            Atrás
          </button>
        ) : isNested ? (
          <button type="button" className="ui-bar-button" onClick={back}>
            Atrás
          </button>
        ) : (
          <button type="button" className="ui-bar-button" onClick={onClose}>
            Cancelar
          </button>
        )
      }
      trailing={
        split ? undefined : (
          <button type="submit" form={FORM_ID} className="ui-bar-button ui-bar-button--strong" disabled={pending}>
            {editing ? 'OK' : 'Añadir'}
          </button>
        )
      }
    >
      {split && editing ? (
        <SplitCompra
          item={editing}
          onDone={() => {
            onClose();
            router.refresh();
          }}
        />
      ) : (
        /* Remount per item so the uncontrolled fields start from its values. A new item's fields
           reset only when the sheet closes, which happens only after a successful save. */
        <ItemForm
          key={editing ? editing.id : `new-${String(open)}`}
          {...props}
          mode={editing ? { kind: 'edit', item: editing } : mode}
          // Photos are loaded for the item the sheet was opened with only; the Bandeja's
          // «Clasificar» is for that one too.
          photos={isNested ? undefined : props.photos}
          reviewMode={isNested ? false : props.reviewMode}
          nested={isNested}
          // The Bandeja saves by filing the item: there, related items show but do not open.
          onOpenRelated={props.reviewMode ? undefined : openRelated}
          onClose={onClose}
          onStartSplit={editing ? () => setSplitting(editing.id) : undefined}
          startTransition={startTransition}
        />
      )}
    </Sheet>
  );
}

type ItemFormProps = ItemSheetProps & {
  startTransition: TransitionStartFunction;
  onStartSplit?: () => void;
  /** Opened from «Relacionado»: its photos are not loaded. */
  nested?: boolean;
  onOpenRelated?: (item: Item) => void;
};

function ItemForm(props: ItemFormProps) {
  const { open, mode, people, photos, reviewMode, nested, onClose, onCreate, onSave, onComplete, onArchive, onDelete, onStartSplit, onOpenRelated, startTransition } = props;
  const router = useRouter();
  const projectOptions = useProjectOptions(open);
  const item = mode.kind === 'edit' ? mode.item : null;
  const defaults = mode.kind === 'new' ? mode.defaults : null;
  // A finished project is not offered, except the one this item (or the new one) already belongs to:
  // otherwise the select would fall to "Ninguno" and saving would take it out of its project.
  const currentProjectId = item?.projectId ?? (mode.kind === 'new' ? mode.defaults.projectId : undefined) ?? null;
  const selectable = (projectOptions?.projects ?? []).filter((p) => p.status !== 'terminado' || p.id === currentProjectId);
  const [type, setType] = useState<ItemType>(item?.type ?? defaults?.type ?? 'tarea');
  const [area, setArea] = useState<Area>(item?.area ?? defaults?.area ?? 'personal');
  const [error, setError] = useState<string | null>(null);
  const stores = useStoreOptions(open && type === 'compra');
  const [status, setStatus] = useState(item?.status ?? '');
  const [storeChoice, setStoreChoice] = useState(item?.storeId ?? '');
  // Blocks a second submit (double tap, Enter) before `pending` re-renders the button.
  const inFlight = useRef(false);
  const due = item?.dueAt ? madridDateTime(new Date(item.dueAt)) : null;
  const source = item ? originalText(item) : null;

  // onSubmit, not <form action>: React resets an action form's fields when the action ends,
  // which would wipe the typed text on failure.
  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;
    const fd = new FormData(e.currentTarget);
    // "Nueva tienda…": the store is created first, then its id goes where a chosen store's would.
    const newStore = type === 'compra' && fd.get('storeId') === NEW_STORE ? String(fd.get('newStoreName') ?? '').trim() : null;
    if (newStore === '') return setError('Escribe el nombre de la tienda.');
    const withStore = async <T,>(save: (storeId: string | null) => Promise<ActionResult<T>>) => {
      if (!newStore) return save(null);
      const created = await settle(() => createStore(newStore), 'No se ha podido crear la tienda.');
      return created.ok ? save(created.value.id) : created;
    };
    let call: () => Promise<ActionResult<unknown>>;
    if (item) {
      const patch = editPatchFromForm(fd, { type, area, reviewMode, item });
      if (!patch.ok) return setError(patch.error);
      call = () => withStore((storeId) => onSave(item, storeId ? { ...patch.value, storeId } : patch.value));
    } else {
      const invalid = newItemFormError(fd);
      if (invalid) return setError(invalid);
      call = () =>
        withStore((storeId) => {
          if (storeId) fd.set('storeId', storeId);
          return onCreate(fd);
        });
    }
    setError(null);
    inFlight.current = true;
    startTransition(async () => {
      const result = await call();
      inFlight.current = false;
      startTransition(() => {
        if (result.ok) onClose();
        else setError(result.error);
      });
    });
  }

  return (
    <form id={FORM_ID} onSubmit={handleSubmit} className="app-form">
      <input type="hidden" name="type" value={type} />
      {type === 'tarea' && <input type="hidden" name="area" value={area} />}
      <InsetList>
        <input
          className="app-input app-input--title"
          name="title"
          defaultValue={item?.title}
          placeholder="Título"
          aria-label="Título"
          autoComplete="off"
          enterKeyHint="done"
        />
        <textarea
          className="app-input app-input--notes"
          name="notes"
          defaultValue={item?.notes ?? ''}
          placeholder="Notas"
          aria-label="Notas"
          rows={4}
        />
      </InsetList>

      {item && item.type === 'video' && type === 'video' && (
        <VideoDetails item={item} categories={props.videoCategories ?? []} cover={photos?.[0]?.url} onRetry={props.onRetryVideo} retrying={props.retryingVideo} />
      )}

      {item?.link && item.type !== 'video' && (
        <InsetList header="Enlace">
          <LinkPreviewCard item={item} />
        </InsetList>
      )}

      {source && (
        <InsetList header="Texto original">
          <p className="app-source-text">
            <LinkText text={source} />
          </p>
        </InsetList>
      )}

      {/* A video's only photo is its cover, already in its header. */}
      {item && !nested && item.type !== 'video' && (
        <InsetList header="Fotos">
          <ItemPhotos itemId={item.id} photos={photos ?? []} />
        </InsetList>
      )}

      {item && (
        <InsetList header="Lista">
          <label className="app-field">
            <span>Mover a</span>
            <select className="app-input" value={type} onChange={(e) => setType(e.target.value as ItemType)}>
              {TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </InsetList>
      )}

      {item && type === item.type && type !== 'libro' && ITEM_TYPES[type].states.length > 2 && (
        <InsetList>
          <label className="app-field">
            <span>Estado</span>
            <select className="app-input" name="status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {ITEM_TYPES[type].states.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </InsetList>
      )}

      {item && type === 'tarea' && type === item.type && status === 'en_espera' && (
        <InsetList footer="Sale de tus pendientes y no avisa hasta el día de volver a mirarla. Sin día, a la semana.">
          <label className="app-field">
            <span>Esperando a</span>
            <input className="app-input" name="waitingFor" placeholder="Persona o respuesta" autoComplete="off" defaultValue={own(item, 'waitingFor')} />
          </label>
          <label className="app-field">
            <span>Volver a mirar el</span>
            <input className="app-input" type="date" name="reviewOn" defaultValue={own(item, 'reviewOn')} />
          </label>
        </InsetList>
      )}

      {type === 'compra' && (
        <InsetList>
          <label className="app-field">
            <span>Cantidad</span>
            <input className="app-input" type="number" name="quantity" min={1} step={1} inputMode="numeric" defaultValue={own(item, 'quantity')} />
          </label>
          <label className="app-field">
            <span>Precio</span>
            <input className="app-input" type="text" name="price" inputMode="decimal" placeholder="€" autoComplete="off" defaultValue={own(item, 'price')} />
          </label>
          <label className="app-field">
            <span>Variante</span>
            <input className="app-input" name="variant" placeholder="Talla, color, modelo…" autoComplete="off" defaultValue={own(item, 'variant')} />
          </label>
          {stores && (
            <>
              <label className="app-field">
                <span>Tienda</span>
                <select className="app-input" name="storeId" value={storeChoice} onChange={(e) => setStoreChoice(e.target.value)}>
                  <option value="">Sin tienda</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  <option value={NEW_STORE}>Nueva tienda…</option>
                </select>
              </label>
              {storeChoice === NEW_STORE && (
                <label className="app-field">
                  <span>Nombre</span>
                  <input className="app-input" name="newStoreName" placeholder="Casio, Amazon…" autoComplete="off" maxLength={80} />
                </label>
              )}
            </>
          )}
          <label className="app-field">
            <span>Urgencia</span>
            <select className="app-input" name="urgency" defaultValue={own(item, 'urgency')}>
              <option value="">Sin indicar</option>
              <option value="baja">Baja</option>
              <option value="media">Media</option>
              <option value="alta">Alta</option>
            </select>
          </label>
        </InsetList>
      )}

      {type === 'idea' && (
        <InsetList>
          <label className="app-field">
            <span>Categoría</span>
            <input className="app-input" name="category" placeholder="Negocio, app, contenido, viaje…" autoComplete="off" defaultValue={own(item, 'category')} />
          </label>
          <label className="app-field">
            <span>Potencial</span>
            <select className="app-input" name="potential" defaultValue={own(item, 'potential')}>
              <option value="">Sin valorar</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {'★'.repeat(n)}
                </option>
              ))}
            </select>
          </label>
          <label className="app-field">
            <span>Siguiente paso</span>
            <input className="app-input" name="nextStep" autoComplete="off" defaultValue={own(item, 'nextStep')} />
          </label>
        </InsetList>
      )}

      {type === 'decision' && (
        <InsetList footer="El día de «Revisar el» te avisa para volver a pensarla. Al marcarla «Tomada» se apunta el día.">
          <label className="app-field app-field--stack">
            <span>Alternativas</span>
            <textarea className="app-input" name="options" rows={2} placeholder="Qué opciones había" defaultValue={own(item, 'options')} />
          </label>
          <label className="app-field app-field--stack">
            <span>Motivo</span>
            <textarea className="app-input" name="reason" rows={2} placeholder="Por qué elegiste esto" defaultValue={own(item, 'reason')} />
          </label>
          <label className="app-field">
            <span>Decidida el</span>
            <input className="app-input" type="date" name="decidedOn" defaultValue={own(item, 'decidedOn')} />
          </label>
          <label className="app-field">
            <span>Revisar el</span>
            <input className="app-input" type="date" name="reviewOn" defaultValue={own(item, 'reviewOn')} />
          </label>
        </InsetList>
      )}

      {type === 'documento' && (
        <InsetList footer="Un mes antes de que venza te avisa. Las fotos del documento se leen solas para poder buscarlas.">
          <label className="app-field">
            <span>Tipo</span>
            <select className="app-input" name="kind" defaultValue={own(item, 'kind')}>
              <option value="">Sin indicar</option>
              <option value="factura">Factura</option>
              <option value="garantia">Garantía</option>
              <option value="contrato">Contrato</option>
              <option value="seguro">Seguro</option>
              <option value="identidad">DNI, pasaporte, carné…</option>
              <option value="suscripcion">Suscripción</option>
              <option value="otro">Otro</option>
            </select>
          </label>
          <label className="app-field">
            <span>Vence el</span>
            <input className="app-input" type="date" name="expiresOn" defaultValue={own(item, 'expiresOn')} />
          </label>
          <label className="app-field">
            <span>Número</span>
            <input className="app-input" name="reference" placeholder="Póliza, contrato…" autoComplete="off" defaultValue={own(item, 'reference')} />
          </label>
          <label className="app-field">
            <span>Emisor</span>
            <input className="app-input" name="issuer" placeholder="Aseguradora, tienda, organismo" autoComplete="off" defaultValue={own(item, 'issuer')} />
          </label>
        </InsetList>
      )}

      {type === 'lugar' && (
        <InsetList footer="Pega el enlace de Google Maps en las notas y queda como su enlace.">
          <label className="app-field">
            <span>Tipo</span>
            <input className="app-input" name="category" placeholder="Restaurante, bar, museo, escapada…" autoComplete="off" defaultValue={own(item, 'category')} />
          </label>
          <label className="app-field">
            <span>Ciudad</span>
            <input className="app-input" name="city" autoComplete="off" defaultValue={own(item, 'city')} />
          </label>
          <label className="app-field">
            <span>Me lo recomendó</span>
            <input className="app-input" name="recommendedBy" autoComplete="off" defaultValue={own(item, 'recommendedBy')} />
          </label>
          <label className="app-field">
            <span>Valoración</span>
            <select className="app-input" name="rating" defaultValue={own(item, 'rating')}>
              <option value="">Sin valorar</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {'★'.repeat(n)}
                </option>
              ))}
            </select>
          </label>
        </InsetList>
      )}

      {type === 'candidatura' && (
        <InsetList footer="Sin «Seguimiento», te la recuerda a los 10 días de enviarla. Al pasarla a «Enviada» se apunta el día si falta.">
          <label className="app-field">
            <span>Empresa</span>
            <input className="app-input" name="company" autoComplete="off" defaultValue={own(item, 'company')} />
          </label>
          <label className="app-field">
            <span>Puesto</span>
            <input className="app-input" name="role" autoComplete="off" defaultValue={own(item, 'role')} />
          </label>
          <label className="app-field">
            <span>Enviada el</span>
            <input className="app-input" type="date" name="appliedOn" defaultValue={own(item, 'appliedOn')} />
          </label>
          <label className="app-field">
            <span>Seguimiento</span>
            <input className="app-input" type="date" name="followUpOn" defaultValue={own(item, 'followUpOn')} />
          </label>
          <label className="app-field">
            <span>CV enviado</span>
            <input className="app-input" name="cv" placeholder="Versión del CV o carta" autoComplete="off" defaultValue={own(item, 'cv')} />
          </label>
          <label className="app-field">
            <span>Contacto</span>
            <input className="app-input" name="contact" placeholder="Persona, correo…" autoComplete="off" defaultValue={own(item, 'contact')} />
          </label>
          <label className="app-field">
            <span>Salario</span>
            <input className="app-input" name="salary" autoComplete="off" defaultValue={own(item, 'salary')} />
          </label>
        </InsetList>
      )}

      {type === 'tarea' && (
        <>
          <div className="app-form__segmented">
            <Segmented label="Área" options={[...AREA_OPTIONS]} value={area} onChange={setArea} />
          </div>
          <InsetList
            footer={`«Fecha» es cuándo piensas hacerla; «Fecha límite», cuándo tiene que estar. Posponer solo mueve la primera.${area === 'trabajo' ? ' Las tareas de Trabajo no se envían a la IA.' : ''}`}
          >
            <label className="app-field">
              <span>Fecha</span>
              <input className="app-input" type="date" name="dueDate" defaultValue={due?.date} />
            </label>
            <label className="app-field">
              <span>Hora</span>
              <input className="app-input" type="time" name="dueTime" defaultValue={item?.hasTime ? due?.time : undefined} />
            </label>
            <label className="app-field">
              <span>Duración (min)</span>
              <input className="app-input" type="number" name="estimateMin" min={1} step={1} inputMode="numeric" placeholder="Opcional" defaultValue={own(item, 'estimateMin')} />
            </label>
            <label className="app-field">
              <span>Fecha límite</span>
              <input className="app-input" type="date" name="deadline" defaultValue={own(item, 'deadline')} />
            </label>
            <label className="app-field">
              <span>Repetir</span>
              <select className="app-input" name="recurrence" defaultValue={own(item, 'recurrence')}>
                <option value="">No se repite</option>
                {REPEATS.map((r) => (
                  <option key={r} value={r}>
                    {REPEAT_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
          </InsetList>
          <SubtasksEditor key={item?.id ?? 'new'} initial={subtasksOf(item)} />
        </>
      )}

      {type === 'libro' && (
        <InsetList footer="El estado de lectura, el enlace y la portada se cambian en Libros.">
          <label className="app-field">
            <span>Autor</span>
            <input
              className="app-input"
              name="author"
              defaultValue={item?.author ?? ''}
              placeholder="Opcional"
              autoComplete="off"
              maxLength={200}
            />
          </label>
        </InsetList>
      )}

      {type === 'regalo' && (
        <InsetList>
          <label className="app-field">
            <span>Para</span>
            <select className="app-input" name="personId" defaultValue={item?.personId ?? defaults?.personId ?? ''}>
              <option value="">Sin persona</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="app-field">
            <span>Precio aproximado</span>
            <input className="app-input" type="text" name="approxPrice" inputMode="decimal" placeholder="€" autoComplete="off" defaultValue={own(item, 'approxPrice')} />
          </label>
          <label className="app-field">
            <span>Ocasión</span>
            <input className="app-input" name="occasion" placeholder="Cumpleaños, Navidad…" autoComplete="off" defaultValue={own(item, 'occasion')} />
          </label>
        </InsetList>
      )}

      {selectable.length > 0 ? (
        <InsetList>
          <label className="app-field">
            <span>Proyecto</span>
            <select className="app-input" name="projectId" defaultValue={item?.projectId ?? defaults?.projectId ?? ''}>
              <option value="">Ninguno</option>
              {selectable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </InsetList>
      ) : (
        defaults?.projectId && <input type="hidden" name="projectId" value={defaults.projectId} />
      )}

      {error && (
        <p className="app-form__error" role="alert">
          {error}
        </p>
      )}

      {item && open && <ItemRelations item={item} onOpen={onOpenRelated} />}

      {item && (
        <InsetList>
          <button type="button" className="ui-row app-action" onClick={() => onComplete(item)}>
            {item.type === 'video' ? (item.status === 'probado' ? 'Aún no lo he probado' : 'Lo he probado') : 'Marcar como hecho'}
          </button>
          <button type="button" className="ui-row app-action" onClick={() => onArchive(item)}>
            Archivar
          </button>
          {item.type === 'compra' && type === 'compra' && item.area !== 'trabajo' && !item.archived && onStartSplit && (
            <button type="button" className="ui-row app-action" onClick={onStartSplit}>
              Separar en productos
            </button>
          )}
          {item.type === 'idea' && !item.projectId && projectOptions?.available && (
            <button
              type="button"
              className="ui-row app-action"
              onClick={() =>
                startTransition(async () => {
                  const result = await settle(() => ideaToProject(item.id), 'No se ha podido crear el proyecto.');
                  if (!result.ok) return setError(result.error);
                  onClose();
                  router.push(`/proyectos/${result.value.id}`);
                })
              }
            >
              Convertir en proyecto
            </button>
          )}
          <button type="button" className="ui-row app-action app-action--destructive" onClick={() => onDelete(item)}>
            Eliminar
          </button>
        </InsetList>
      )}

      {item && open && (
        <ItemHistory
          key={item.id}
          item={item}
          onRestored={() => {
            onClose();
            router.refresh();
          }}
        />
      )}

      {item && <p className="app-sheet-meta">{itemMetaLine(item, madridDateTime(new Date()).date)}</p>}
    </form>
  );
}

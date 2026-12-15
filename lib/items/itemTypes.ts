/**
 * Registro de tipos de item: la única fuente de verdad de qué tipos existen, qué estados tienen,
 * qué campos propios guardan (`items.data`, validados con Zod) y cómo se pintan por defecto.
 *
 * Añadir un tipo = añadir una entrada a ITEM_TYPES. Todo lo demás (ids, validación, estado
 * inicial, comprobaciones de estado) se deriva de aquí. Sin imports de servidor: lo usan la UI,
 * los repositorios, el clasificador y la migración.
 *
 * Qué NO va en `fields`: lo que se filtra, ordena o enlaza vive en columnas o tablas hijas
 * (persona, tienda, enlaces, fechas de aviso, tags). Aquí solo los datos propios del tipo.
 * Los identificadores van en inglés, como el resto del código; los valores, en español.
 */
import { z } from 'zod';
import { REPEATS } from '@/lib/recurrence';
import { isValidDate } from '@/lib/time';

const date = z.string().refine(isValidDate, 'Fecha no válida');
const text = z.string().trim().min(1);
const money = z.number().nonnegative();
const rating = z.number().int().min(1).max(5);

export type ItemState = { id: string; label: string };

export interface ItemTypeDef {
  label: string;
  plural: string;
  /** Clave de icono; la UI la traduce a un componente (components/icons.tsx). */
  icon: string;
  /** Campos propios del tipo: lo que se guarda en `items.data`. Estricto: una clave desconocida es un error. */
  fields: z.ZodType<Record<string, unknown>>;
  states: readonly ItemState[];
  /** Estado de un item nuevo. Nunca uno de `doneStates`. */
  initialState: string;
  /** Estados que cierran el item (hecho, comprado, descartado…). */
  doneStates: readonly string[];
  /** El estado que pone el check de completar o "Marcar como hecho" (tarea → hecha, compra → comprado…). */
  completeState: string;
  /** Si la fila lleva el círculo de completar (tareas y compras), o solo estado (ideas, libros…). */
  hasCheck: boolean;
  defaultView: 'list' | 'cards' | 'grouped';
}

const states = (...pairs: [string, string][]): ItemState[] => pairs.map(([id, label]) => ({ id, label }));

export const ITEM_TYPES = {
  tarea: {
    label: 'Tarea',
    plural: 'Tareas',
    icon: 'check-circle',
    fields: z.strictObject({
      subtasks: z.array(z.strictObject({ title: text, done: z.boolean() })).optional(),
      recurrence: z.enum(REPEATS).optional(),
      context: z.enum(['casa', 'ordenador', 'recados']).optional(),
      /** Minutos. */
      estimateMin: z.number().int().positive().optional(),
      /** Fecha límite ("YYYY-MM-DD", día de Madrid): cuándo tiene que estar. `dueAt` es cuándo se piensa hacer; posponer solo mueve esa. */
      deadline: date.optional(),
      /** En espera: de quién o de qué se espera respuesta. */
      waitingFor: text.optional(),
      /** En espera: desde cuándo ("YYYY-MM-DD"); lo pone la app al pasar a espera. */
      waitingSince: date.optional(),
      /** En espera: cuándo volver a mirarla ("YYYY-MM-DD"). Sin ella, a los 7 días de `waitingSince`. */
      reviewOn: date.optional(),
      /** «Mi prioridad de hoy»: el día ("YYYY-MM-DD") en que Marc la eligió. Caduca sola al día siguiente. */
      focusOn: date.optional(),
    }),
    states: states(['pendiente', 'Pendiente'], ['en_espera', 'En espera'], ['hecha', 'Hecha']),
    initialState: 'pendiente',
    doneStates: ['hecha'],
    completeState: 'hecha',
    hasCheck: true,
    defaultView: 'list',
  },
  idea: {
    label: 'Idea',
    plural: 'Ideas',
    icon: 'lightbulb',
    fields: z.strictObject({
      /** Libre: las categorías (negocio, app, contenido, viaje…) serán configurables en Ajustes. */
      category: text.optional(),
      potential: rating.optional(),
      nextStep: text.optional(),
    }),
    states: states(['semilla', 'Semilla'], ['explorando', 'Explorando'], ['en_marcha', 'En marcha'], ['descartada', 'Descartada']),
    initialState: 'semilla',
    doneStates: ['descartada'],
    completeState: 'en_marcha',
    hasCheck: false,
    defaultView: 'cards',
  },
  compra: {
    label: 'Compra',
    plural: 'Compras',
    icon: 'cart',
    fields: z.strictObject({
      quantity: z.number().int().positive().default(1),
      price: money.optional(),
      currency: z
        .string()
        .regex(/^[A-Z]{3}$/)
        .default('EUR'),
      /** Talla, color, modelo… */
      variant: text.optional(),
      urgency: z.enum(['baja', 'media', 'alta']).optional(),
      purchasedAt: date.optional(),
      finalPrice: money.optional(),
      /** Ruta de la factura en el bucket de Storage. */
      invoicePath: text.optional(),
      warrantyEndsAt: date.optional(),
    }),
    states: states(['quiero', 'Quiero'], ['en_carrito', 'En el carrito'], ['comprado', 'Comprado'], ['descartado', 'Descartado']),
    initialState: 'quiero',
    doneStates: ['comprado', 'descartado'],
    completeState: 'comprado',
    hasCheck: true,
    defaultView: 'grouped',
  },
  regalo: {
    label: 'Regalo',
    plural: 'Regalos',
    icon: 'gift',
    fields: z.strictObject({
      occasion: text.optional(),
      approxPrice: money.optional(),
      /** Año en que se regaló, para no repetir. */
      givenYear: z.number().int().min(1900).max(2200).optional(),
    }),
    states: states(['idea', 'Idea'], ['comprado', 'Comprado'], ['envuelto', 'Envuelto'], ['entregado', 'Entregado']),
    initialState: 'idea',
    doneStates: ['entregado'],
    completeState: 'entregado',
    hasCheck: false,
    defaultView: 'grouped',
  },
  libro: {
    label: 'Libro',
    plural: 'Libros',
    icon: 'book',
    fields: z.strictObject({
      author: text.optional(),
      pages: z.number().int().positive().optional(),
      rating: rating.optional(),
      /** Notas y citas de lectura, en markdown. */
      readingNotes: z.string().optional(),
      recommendedBy: text.optional(),
      /** Portada (https), de Open Library o Google Books; una foto subida tiene prioridad al mostrarla. */
      cover: z.string().url().max(500).optional(),
    }),
    states: states(['por_leer', 'Por leer'], ['leyendo', 'Leyendo'], ['leido', 'Leídos'], ['abandonado', 'Abandonados']),
    initialState: 'por_leer',
    doneStates: ['leido', 'abandonado'],
    completeState: 'leido',
    hasCheck: false,
    defaultView: 'cards',
  },
  enlace: {
    label: 'Enlace',
    plural: 'Enlaces',
    icon: 'link',
    fields: z.strictObject({
      kind: z.enum(['articulo', 'video', 'short', 'hilo', 'herramienta']).optional(),
      /** Resumen de la IA. */
      summary: z.string().optional(),
    }),
    states: states(['por_ver', 'Por ver'], ['visto', 'Visto']),
    initialState: 'por_ver',
    doneStates: ['visto'],
    completeState: 'visto',
    hasCheck: false,
    defaultView: 'cards',
  },
  nota: {
    label: 'Nota',
    plural: 'Notas',
    icon: 'note',
    fields: z.strictObject({}),
    // Sin estados en la spec; `status` nunca es nulo, así que una nota siempre está "activa".
    states: states(['activa', 'Activa']),
    initialState: 'activa',
    doneStates: [],
    completeState: 'activa',
    hasCheck: false,
    defaultView: 'list',
  },
  candidatura: {
    label: 'Candidatura',
    plural: 'Candidaturas',
    icon: 'briefcase',
    fields: z.strictObject({
      company: text.optional(),
      /** Puesto. */
      role: text.optional(),
      /** "YYYY-MM-DD": cuándo se envió (lo pone la app al pasar a «Enviada» si falta). */
      appliedOn: date.optional(),
      /** "YYYY-MM-DD": cuándo volver a mirarla (llamar, escribir). Sin ella, a los 10 días de enviarla. */
      followUpOn: date.optional(),
      /** Qué CV o carta se mandó. */
      cv: text.optional(),
      contact: text.optional(),
      salary: text.optional(),
    }),
    states: states(['por_enviar', 'Por enviar'], ['enviada', 'Enviada'], ['entrevistas', 'En entrevistas'], ['oferta', 'Oferta'], ['aceptada', 'Aceptada'], ['descartada', 'Descartada']),
    initialState: 'por_enviar',
    doneStates: ['aceptada', 'descartada'],
    completeState: 'aceptada',
    hasCheck: false,
    defaultView: 'list',
  },
  decision: {
    label: 'Decisión',
    plural: 'Decisiones',
    icon: 'scale',
    fields: z.strictObject({
      /** Las alternativas que se pesaron. */
      options: text.optional(),
      /** Por qué se eligió lo que se eligió. */
      reason: text.optional(),
      /** "YYYY-MM-DD": cuándo se decidió (lo pone la app al pasarla a «Tomada» si falta). */
      decidedOn: date.optional(),
      /** "YYYY-MM-DD": cuándo volver a pensarla; ese día sale un aviso. */
      reviewOn: date.optional(),
    }),
    states: states(['por_decidir', 'Por decidir'], ['tomada', 'Tomada'], ['descartada', 'Descartada']),
    initialState: 'por_decidir',
    doneStates: ['descartada'],
    completeState: 'tomada',
    hasCheck: false,
    defaultView: 'list',
  },
  documento: {
    label: 'Documento',
    plural: 'Documentos',
    icon: 'doc',
    fields: z.strictObject({
      kind: z.enum(['factura', 'garantia', 'contrato', 'seguro', 'identidad', 'suscripcion', 'otro']).optional(),
      /** Número de póliza, de contrato, de documento… */
      reference: text.optional(),
      /** Quién lo emite: aseguradora, tienda, organismo. */
      issuer: text.optional(),
      /** "YYYY-MM-DD": cuándo vence o hay que renovarlo; un mes antes sale un aviso. */
      expiresOn: date.optional(),
    }),
    states: states(['vigente', 'Vigente'], ['caducado', 'Caducado']),
    initialState: 'vigente',
    doneStates: ['caducado'],
    completeState: 'caducado',
    hasCheck: false,
    defaultView: 'list',
  },
  lugar: {
    label: 'Lugar',
    plural: 'Lugares',
    icon: 'pin',
    fields: z.strictObject({
      /** Restaurante, bar, museo, escapada… libre. */
      category: text.optional(),
      city: text.optional(),
      recommendedBy: text.optional(),
      rating: rating.optional(),
    }),
    states: states(['por_ir', 'Por ir'], ['visitado', 'Visitado']),
    initialState: 'por_ir',
    doneStates: ['visitado'],
    completeState: 'visitado',
    hasCheck: false,
    defaultView: 'list',
  },
  video: {
    label: 'Vídeo',
    plural: 'Vídeos',
    icon: 'play',
    fields: z.strictObject({
      /** De dónde es. Opcional: «Mover a → Vídeo» empieza sin campos; el procesado lo saca del enlace. */
      source: z.enum(['instagram', 'youtube']).optional(),
      /** Una de las categorías (lib/videos/url.ts más las de Ajustes); la elige la IA. */
      category: text.optional(),
      /** Cuenta de Instagram o canal de YouTube. */
      author: text.optional(),
      /** La descripción del post, tal cual. */
      caption: z.string().optional(),
      durationSec: z.number().int().nonnegative().optional(),
      /** Lo que hay que saber sin ver el vídeo: qué es, cómo se hace, cantidades, tiempos, trucos. */
      summary: z.string().optional(),
      isRecipe: z.boolean().optional(),
      ingredients: z.array(z.string()).optional(),
      steps: z.array(z.string()).optional(),
      /** Lo que se dice y el texto en pantalla, en su idioma. */
      transcript: z.string().optional(),
      /** El procesado con la IA (lib/videos/process.ts). La portada es la primera foto del item. */
      processing: z.enum(['pendiente', 'listo', 'error']).default('pendiente'),
      processingError: z.string().optional(),
      attempts: z.number().int().nonnegative().default(0),
      /** ISO: cuándo terminó el procesado. */
      processedAt: z.string().optional(),
    }),
    // «Lo he probado» no cierra: un vídeo probado se sigue buscando igual.
    states: states(['guardado', 'Guardado'], ['probado', 'Lo he probado']),
    initialState: 'guardado',
    doneStates: [],
    completeState: 'probado',
    hasCheck: false,
    defaultView: 'cards',
  },
} as const satisfies Record<string, ItemTypeDef>;

export type ItemTypeId = keyof typeof ITEM_TYPES;
export const ITEM_TYPE_IDS = Object.keys(ITEM_TYPES) as ItemTypeId[];

/** Los campos propios de un tipo, tal como los devuelve su esquema (con los valores por defecto aplicados). */
export type ItemData<T extends ItemTypeId> = z.output<(typeof ITEM_TYPES)[T]['fields']>;

export function isItemType(v: unknown): v is ItemTypeId {
  return typeof v === 'string' && Object.hasOwn(ITEM_TYPES, v);
}

export function defaultStatus(type: ItemTypeId): string {
  return ITEM_TYPES[type].initialState;
}

export function isValidStatus(type: ItemTypeId, status: string): boolean {
  return ITEM_TYPES[type].states.some((s) => s.id === status);
}

export function isDoneStatus(type: ItemTypeId, status: string): boolean {
  return (ITEM_TYPES[type].doneStates as readonly string[]).includes(status);
}

/**
 * Valida `data` con el esquema del tipo y devuelve el resultado normalizado. Lanza si el tipo no
 * está en el registro o si los datos no encajan. Es la puerta única por la que pasan los campos
 * propios antes de llegar a la base de datos.
 */
export function parseItemData(type: string, data: unknown): Record<string, unknown> {
  if (!isItemType(type)) throw new Error(`Tipo de item desconocido: ${type}`);
  return ITEM_TYPES[type].fields.parse(data);
}

/** Abierto = lo que enseña una lista de pendientes: ni archivado ni en un estado que cierra su tipo. */
export function isOpen(item: { type: string; status: string; archived?: boolean }): boolean {
  if (item.archived) return false;
  return !(isItemType(item.type) && isDoneStatus(item.type, item.status));
}

/** Lo que una fila cerrada dice de sí misma: "Archivado" o el nombre de su estado ("Hecha", "Comprado"…); null si sigue abierta. */
export function closedLabel(item: { type: string; status: string; archived?: boolean }): string | null {
  if (item.archived) return 'Archivado';
  if (isOpen(item) || !isItemType(item.type)) return null;
  return ITEM_TYPES[item.type].states.find((s) => s.id === item.status)?.label ?? null;
}

/** El estado que pone "completar" para este tipo. */
export function completionStatus(type: ItemTypeId): string {
  return ITEM_TYPES[type].completeState;
}

/** Estado de lectura de un libro antes de la fase 1 (columna reading_state). */
const LEGACY_READING = ['por_leer', 'leyendo', 'leido'];

/**
 * Traduce un estado de antes de la fase 1 (pendiente, hecho, archivado, más el reading_state de
 * los libros) al estado propio del tipo y al flag `archived`. Un estado que ya es del tipo no
 * cambia; un valor desconocido cae al estado inicial. Pura: la usan el lector de filas (para que
 * la app funcione antes y después de migrar) y el script de migración.
 */
export function normalizeLegacyStatus(
  type: ItemTypeId,
  raw: string,
  readingState: string | null,
): { status: string; archived: boolean } {
  const archived = raw === 'archivado';
  if (type === 'libro') {
    const reading = readingState && LEGACY_READING.includes(readingState) ? readingState : null;
    if (isValidStatus(type, raw) && raw !== 'pendiente') return { status: raw, archived: false };
    if (raw === 'hecho') return { status: reading ?? 'leido', archived: false };
    return { status: reading ?? defaultStatus(type), archived };
  }
  if (isValidStatus(type, raw)) return { status: raw, archived: false };
  if (raw === 'pendiente') return { status: defaultStatus(type), archived: false };
  if (raw === 'hecho') return { status: completionStatus(type), archived: false };
  return { status: defaultStatus(type), archived };
}

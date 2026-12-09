/**
 * The answers to a notice beyond Hecho/Posponer/Archivar: «Más adelante» (30 days), «No me
 * recuerdes» (for good) and «En espera» (a task waits for someone). In «Para hoy» and on Telegram.
 * Recorded as `posponer`, a value the database already admits. Pure: messages.ts uses it too.
 */
export const ANSWERS = ['mas_adelante', 'no_recordar', 'espera'] as const;
export type Answer = (typeof ANSWERS)[number];

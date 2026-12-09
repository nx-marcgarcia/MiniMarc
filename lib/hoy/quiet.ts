/** Hoy: the blocks with nothing to show, in one line. Pure. */

/**
 * What has nothing to show, said once at the end instead of a header over an empty line:
 * «Sin fechas especiales en dos semanas y la Bandeja al día.»
 */
export function quietLine(opts: { noDates: boolean; inboxClear: boolean }): string | null {
  const parts = [opts.noDates && 'sin fechas especiales en dos semanas', opts.inboxClear && 'la Bandeja al día'].filter(Boolean) as string[];
  if (parts.length === 0) return null;
  const line = parts.join(' y ');
  return `${line.charAt(0).toUpperCase()}${line.slice(1)}.`;
}

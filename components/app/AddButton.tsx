import { PlusIcon } from '@/components/icons';

/**
 * The bar's «+ Añadir»: icon and word, the same on every screen (a lone «+» was easy to miss).
 * `what` («Nuevo libro») completes its name, «Añadir (nuevo libro)», so it never clashes with a sheet's own «Añadir».
 */
export function AddButton({ onClick, what, hint }: { onClick: () => void; what?: string; hint?: string }) {
  return (
    <button
      type="button"
      className="ui-bar-button app-add-button"
      aria-label={what ? `Añadir (${what.toLocaleLowerCase('es')})` : undefined}
      title={[what, hint].filter(Boolean).join('. ') || undefined} onClick={onClick}>
      <PlusIcon />
      Añadir
    </button>
  );
}

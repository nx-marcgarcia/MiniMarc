/**
 * «Guardar fragmento» (extensión, bloque 5 v2): el texto seleccionado en una página, con un
 * comentario opcional, se guarda como una nota enlazada a la página. Si ya hay un enlace guardado
 * de esa página, la nota se relaciona con él (0015). Nunca pasa por la IA.
 */
import type { Item, Origin } from '@/lib/db/types';
import type { RelationsRepo } from '@/lib/db/relations';
import type { ItemsRepo } from '@/lib/db/items';

export const MAX_QUOTE = 2000;
const TITLE_CHARS = 80;

export type FragmentInput = { quote: string; url: string; pageTitle?: string; comment?: string; area?: 'trabajo' };

export type FragmentDeps = { items: ItemsRepo; relations?: RelationsRepo };

export type FragmentResult = { item: Item; relatedTo: Item | null };

/** The same page whatever the #anchor, the trailing slash or the host's case. */
export function samePage(a: string, b: string): boolean {
  const key = (u: string) => {
    try {
      const url = new URL(u.trim());
      url.hash = '';
      return `${url.protocol}//${url.host.toLowerCase()}${url.pathname.replace(/\/+$/, '')}${url.search}`;
    } catch {
      return u.trim();
    }
  };
  return key(a) === key(b);
}

/** «Lo que importa es…» — the start of the quote on one line, cut at a word. */
export function fragmentTitle(quote: string): string {
  const flat = quote.replace(/\s+/g, ' ').trim();
  if (flat.length <= TITLE_CHARS) return `«${flat}»`;
  const cut = flat.slice(0, TITLE_CHARS);
  const atWord = cut.slice(0, Math.max(cut.lastIndexOf(' '), TITLE_CHARS / 2));
  return `«${atWord.trimEnd()}…»`;
}

/** The note: the quote as a markdown quote, the comment under it, and where it came from. */
export function fragmentNotes({ quote, url, pageTitle, comment }: FragmentInput): string {
  const quoted = quote
    .trim()
    .split(/\r?\n/)
    .map((l) => `> ${l}`.trimEnd())
    .join('\n');
  const source = pageTitle?.trim() ? `De «${pageTitle.trim()}»: ${url.trim()}` : url.trim();
  return [quoted, comment?.trim(), source].filter(Boolean).join('\n\n');
}

export async function saveFragment(input: FragmentInput, deps: FragmentDeps, origin: Origin): Promise<FragmentResult> {
  const quote = input.quote.trim();
  if (!quote) throw new Error('El fragmento está vacío');
  const item = await deps.items.createItem({
    type: 'nota',
    title: fragmentTitle(quote),
    notes: fragmentNotes({ ...input, quote }),
    link: input.url.trim(),
    area: input.area === 'trabajo' ? 'trabajo' : null,
    origin,
  });
  let relatedTo: Item | null = null;
  if (deps.relations) {
    const links = await deps.items.listItems({ type: 'enlace' });
    const page = links.find((l) => !l.deletedAt && l.link && samePage(l.link, input.url));
    if (page) {
      // Before 0015 the note is still saved; it just is not related yet.
      relatedTo = await deps.relations.relate(item.id, page.id).then(
        () => page,
        () => null,
      );
    }
  }
  return { item, relatedTo };
}

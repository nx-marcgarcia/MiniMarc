/**
 * El repositorio de items, más el procesado de un vídeo cada vez que un guardado lo deja
 * pendiente: uno nuevo, uno movido a Vídeos («Mover a») o uno que se vuelve a poner pendiente
 * («Reintentar»). Puro: quién lo procesa (en el servidor, `after`) entra por `schedule`.
 * Nunca uno de Trabajo, y un fallo al programarlo nunca tumba el guardado.
 */
import type { ItemsRepo } from '@/lib/db/items';
import type { Item } from '@/lib/db/types';

const isPending = (item: Item) => item.type === 'video' && item.area !== 'trabajo' && !item.deletedAt && item.data.processing === 'pendiente';

export function withVideoProcessing(repo: ItemsRepo, schedule: (item: Item) => void): ItemsRepo {
  const safe = (item: Item) => {
    try {
      schedule(item);
    } catch {
      // El cron lo reintenta.
    }
  };
  return {
    ...repo,
    async createItem(input, opts) {
      const item = await repo.createItem(input, opts);
      if (isPending(item)) safe(item);
      return item;
    },
    async updateItem(id, patch) {
      const asked = patch.type === 'video' || (patch.data !== undefined && patch.data.processing === 'pendiente');
      // Only a real change into pending: saving the sheet of a video that is still being processed
      // (the form always sends its type) must not start a second workflow or analysis.
      const before = asked ? (await repo.listItems({ type: 'video' })).find((i) => i.id === id) : undefined;
      const item = await repo.updateItem(id, patch);
      if (asked && isPending(item) && !(before && isPending(before))) safe(item);
      return item;
    },
  };
}

/** The cron's AI upkeep (0017): read photo texts first, so that the vectors include them. */
import type { Embedder } from '@/lib/ai/provider';
import type { EmbeddingStore } from '@/lib/db/embeddings';
import type { ProjectsRepo } from '@/lib/db/projects';
import { refreshEmbeddings } from './index';
import { readPhotoTexts, type PhotoTextDeps } from './photoText';

export type UpkeepResult = { photosRead: number; embedded: number; failed: boolean };

export function workProjectIdsFrom(projects: Pick<ProjectsRepo, 'listProjects'>) {
  return async () => new Set((await projects.listProjects()).filter((p) => p.area === 'trabajo').map((p) => p.id));
}

export async function brainUpkeep(deps: Omit<PhotoTextDeps, 'workProjectIds'> & { projects: Pick<ProjectsRepo, 'listProjects'>; store: EmbeddingStore; embedder: Embedder }): Promise<UpkeepResult> {
  const workProjectIds = workProjectIdsFrom(deps.projects);
  const r: UpkeepResult = { photosRead: 0, embedded: 0, failed: false };
  // Each part on its own: the cap or a hiccup in one never stops the other.
  try {
    r.photosRead = await readPhotoTexts({ ...deps, workProjectIds });
  } catch {
    r.failed = true;
  }
  try {
    r.embedded = (await refreshEmbeddings({ items: deps.items, workProjectIds, store: deps.store, embedder: deps.embedder })).embedded;
  } catch {
    r.failed = true;
  }
  return r;
}

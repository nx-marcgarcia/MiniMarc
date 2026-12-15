/**
 * Pide a GitHub Actions el workflow de Instagram (.github/workflows/video.yml) con
 * `repository_dispatch`. El token nunca sale en un error.
 */
export type GithubConfig = { token: string; repo: string };

export const DEFAULT_GITHUB_REPO = 'nx-marcgarcia/MiniMarc';

export function githubFromEnv(env: Record<string, string | undefined>): GithubConfig | null {
  const token = env.GITHUB_DISPATCH_TOKEN?.trim();
  if (!token) return null;
  return { token, repo: env.GITHUB_REPO?.trim() || DEFAULT_GITHUB_REPO };
}

export async function dispatchVideo(cfg: GithubConfig, item: { id: string; link: string | null }, fetchImpl: typeof fetch = fetch): Promise<void> {
  let res: Response;
  try {
    res = await fetchImpl(`https://api.github.com/repos/${cfg.repo}/dispatches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ event_type: 'video', client_payload: { itemId: item.id, url: item.link } }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error('GitHub: sin respuesta');
  }
  if (res.status !== 204) throw new Error(`GitHub: HTTP ${res.status}`);
}

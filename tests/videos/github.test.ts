import { describe, expect, it } from 'vitest';
import { dispatchVideo } from '@/lib/videos/github';

describe('dispatchVideo', () => {
  it('pide el workflow con el id y la URL', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    await dispatchVideo({ token: 'tok', repo: 'nx/MiniMarc' }, { id: 'v1', link: 'https://www.instagram.com/reel/X1/' }, fetchImpl);
    expect(calls[0].url).toBe('https://api.github.com/repos/nx/MiniMarc/dispatches');
    expect(calls[0].init.method).toBe('POST');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ event_type: 'video', client_payload: { itemId: 'v1', url: 'https://www.instagram.com/reel/X1/' } });
  });

  it('lanza si GitHub no lo acepta, sin el token en el mensaje', async () => {
    const fetchImpl = (async () => new Response('{"message":"Bad credentials"}', { status: 401 })) as unknown as typeof fetch;
    await expect(dispatchVideo({ token: 'secreto', repo: 'nx/MiniMarc' }, { id: 'v1', link: 'x' }, fetchImpl)).rejects.toThrow(/GitHub/);
    await expect(dispatchVideo({ token: 'secreto', repo: 'nx/MiniMarc' }, { id: 'v1', link: 'x' }, fetchImpl)).rejects.not.toThrow(/secreto/);
  });
});

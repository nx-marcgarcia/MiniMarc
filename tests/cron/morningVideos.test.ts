import { describe, expect, it } from 'vitest';
import { runMorning, type MorningDeps } from '@/lib/cron/morning';
import { createItemsRepo } from '@/lib/db/items';
import { createMemoryBackend } from '@/lib/db/memory';
import { createPhotosRepo } from '@/lib/db/photos';
import type { Settings } from '@/lib/db/settings';

// A Saturday: no briefing, no weekly; only the maintenance runs.
const SATURDAY = new Date('2026-12-12T10:00:00.000Z');

function deps(retryVideos?: () => Promise<number>): MorningDeps {
  const db = createMemoryBackend({ now: () => SATURDAY });
  const settings = { digestHour: 9, tz: 'Europe/Madrid', weeklyDigest: 'off', reminderTimes: [], mutedKinds: [] } as unknown as Settings;
  return {
    now: SATURDAY,
    settings: { get: async () => settings, update: async () => {} },
    items: createItemsRepo(db, { now: () => SATURDAY }),
    calendar: async () => {
      throw new Error('no calendar');
    },
    buildDigest: async () => {
      throw new Error('not due');
    },
    buildWeekDigest: async () => {
      throw new Error('not due');
    },
    subscriptions: async () => [],
    sendPush: async () => {},
    photos: createPhotosRepo(db),
    storage: { remove: async () => {} },
    invalidate: () => {},
    ...(retryVideos && { retryVideos }),
  };
}

describe('runMorning · vídeos', () => {
  it('reintenta los vídeos y lo cuenta', async () => {
    expect((await runMorning(deps(async () => 2))).videosRetried).toBe(2);
  });

  it('si el reintento falla, el resto sigue y no cuenta como fallo de mantenimiento', async () => {
    const r = await runMorning(
      deps(async () => {
        throw new Error('gemini down');
      }),
    );
    expect(r).toMatchObject({ videosRetried: 0, maintenanceFailed: false });
  });
});

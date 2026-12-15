/** Real wiring for /api/telegram/webhook: service-role repos scoped to Marc (single user). Server only. */
import { UserError } from '@/lib/actions/result';
import { calendarGatewayFor } from '@/lib/calendar/server';
import { taskSyncHook } from '@/lib/calendar/taskSync';
import { revalidateUser } from '@/lib/cache/server';
import { WRITES } from '@/lib/cache/tags';
import { resolveUserId } from '@/lib/cron/server';
import { createSupabaseItemsRepo } from '@/lib/db/items';
import { createSupabasePeopleRepo } from '@/lib/db/people';
import { createSupabaseResurfacingRepo } from '@/lib/db/resurfacing';
import { actOnEvent, answerEvent, isAnswer } from '@/lib/resurfacing/actions';
import { createAdminClient } from '@/lib/supabase/admin';
import { DEFAULT_TZ } from '@/lib/time';
import { saveVideo } from '@/lib/videos/save';
import { withServerVideos } from '@/lib/videos/server';
import { createTelegramClient } from './client';
import { appUrlFromEnv, telegramFromEnv } from './env';
import type { WebhookDeps } from './webhook';

export function webhookDeps(): WebhookDeps {
  const tg = telegramFromEnv(process.env);
  const admin = createAdminClient();
  let user: Promise<string | null> | undefined;
  const userId = () => (user ??= resolveUserId(admin));

  return {
    secret: process.env.TELEGRAM_WEBHOOK_SECRET,
    chatId: tg?.chatId,
    telegram: tg ? createTelegramClient(tg.token) : null,
    async act(eventId, action) {
      const id = await userId();
      if (!id) throw new UserError('No encuentro tu usuario.');
      const actDeps = {
        items: createSupabaseItemsRepo(admin, { userId: id }),
        people: createSupabasePeopleRepo(admin, { userId: id }),
        resurfacing: createSupabaseResurfacingRepo(admin, { userId: id }),
        now: () => new Date(),
        tz: process.env.APP_TZ || DEFAULT_TZ,
        sync: taskSyncHook(() => calendarGatewayFor(id)),
      };
      return isAnswer(action) ? answerEvent(actDeps, eventId, action) : actOnEvent(actDeps, eventId, action);
    },
    appUrl: appUrlFromEnv(process.env),
    async saveVideo(video, text) {
      const id = await userId();
      if (!id) throw new UserError('No encuentro tu usuario.');
      // Origin 'web': the column only allows web, siri and extension (0001).
      return saveVideo(withServerVideos(createSupabaseItemsRepo(admin, { userId: id }), id), video, { origin: 'web', sourceText: text });
    },
    invalidate() {
      void userId().then((id) => id && revalidateUser(id, WRITES.item));
    },
  };
}

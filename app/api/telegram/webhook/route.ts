import { connection } from 'next/server';
import { handleTelegramWebhook } from '@/lib/telegram/webhook';
import { webhookDeps } from '@/lib/telegram/server';

// A shared reel or Short is analysed after the response (`after`), within this duration.
export const maxDuration = 300;

// Telegram's webhook (setWebhook with secret_token = TELEGRAM_WEBHOOK_SECRET). See docs/despliegue.md, "Telegram".
export async function POST(request: Request) {
  await connection();
  return handleTelegramWebhook(request, webhookDeps());
}

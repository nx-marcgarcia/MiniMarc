import { after, connection } from 'next/server';
import { revalidateUser } from '@/lib/cache/server';
import { WRITES } from '@/lib/cache/tags';
import { resolveUserId } from '@/lib/cron/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { handleVideoIngest } from '@/lib/videos/ingest';
import { serverProcessDeps } from '@/lib/videos/server';

// The analysis runs after the response, within this duration.
export const maxDuration = 300;

// Called by .github/workflows/video.yml with `Authorization: Bearer ${VIDEO_INGEST_SECRET}`. See docs/videos.md.
export async function POST(request: Request) {
  await connection();
  const userId = await resolveUserId(createAdminClient());
  if (!userId) return Response.json({ message: 'Sin usuario' }, { status: 503 });
  const res = await handleVideoIngest(request, {
    secret: process.env.VIDEO_INGEST_SECRET,
    process: serverProcessDeps(userId),
    after: (task) => after(task),
  });
  if (res.status < 300) after(() => revalidateUser(userId, WRITES.item));
  return res;
}

import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ScreenFallback } from '@/components/items/ScreenFallback';
import { VideosScreen } from '@/components/videos/VideosScreen';
import { readVideos } from '@/lib/cache/videoReads';

export const metadata: Metadata = { title: 'Vídeos' };

type SearchParams = Promise<{ item?: string | string[] }>;

export default function VideosPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<ScreenFallback title="Vídeos" />}>
      <Videos searchParams={searchParams} />
    </Suspense>
  );
}

/** Reels and Shorts, by cover, with what the AI read in them. `?item=` opens one (Telegram). */
async function Videos({ searchParams }: { searchParams: SearchParams }) {
  const [{ items, photos, categories }, { item }] = await Promise.all([readVideos(), searchParams]);
  return <VideosScreen key={typeof item === 'string' ? item : ''} items={items} photos={photos} categories={categories} openId={typeof item === 'string' ? item : undefined} />;
}

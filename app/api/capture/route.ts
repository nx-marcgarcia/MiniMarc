import { connection } from 'next/server';
import { captureOptions, handleCapture } from '@/lib/capture/handler';
import { captureRouteDeps } from '@/lib/capture/server';

// A shared reel or Short is analysed after the response (`after`), within this duration.
export const maxDuration = 300;

export async function POST(request: Request) {
  await connection();
  return handleCapture(request, captureRouteDeps);
}

export async function OPTIONS(request: Request) {
  await connection();
  return captureOptions(request);
}

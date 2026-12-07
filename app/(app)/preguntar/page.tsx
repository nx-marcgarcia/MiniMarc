import type { Metadata } from 'next';
import { AskScreen } from '@/components/preguntar/AskScreen';

export const metadata: Metadata = { title: 'Pregúntale a mi cerebro' };

export default function PreguntarPage() {
  return <AskScreen />;
}

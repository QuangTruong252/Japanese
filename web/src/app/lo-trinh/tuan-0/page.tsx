import { Suspense } from 'react';
import { RoadmapScreen } from '@/components/roadmap/integration/Screen';
import { Week0Route } from '@/components/roadmap/week0/Week0Route';

export const metadata = { title: 'Kiểm tra bài 1–14 · MaiPace' };

export default function Week0Page() {
  return <Suspense><RoadmapScreen><Week0Route /></RoadmapScreen></Suspense>;
}

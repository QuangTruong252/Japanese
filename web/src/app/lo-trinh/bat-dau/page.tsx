import { Suspense } from 'react';
import { EnrollRoute } from '@/components/roadmap/integration/EnrollRoute';
import { RoadmapScreen } from '@/components/roadmap/integration/Screen';

export const metadata = { title: 'Bắt đầu lộ trình · MaiPace' };

export default function EnrollPage() {
  return <Suspense><RoadmapScreen><EnrollRoute /></RoadmapScreen></Suspense>;
}

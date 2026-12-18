import { Suspense } from 'react';
import { MapRoute } from '@/components/roadmap/integration/MapRoute';
import { RoadmapScreen } from '@/components/roadmap/integration/Screen';

export const metadata = { title: 'Lộ trình · MaiPace' };

export default function RoadmapPage() {
  return <Suspense><RoadmapScreen><MapRoute /></RoadmapScreen></Suspense>;
}

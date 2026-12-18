import { Suspense } from 'react';
import { RoadmapScreen } from '@/components/roadmap/integration/Screen';
import { SettingsRoute } from '@/components/roadmap/integration/SettingsRoute';

export const metadata = { title: 'Cấu hình lộ trình · MaiPace' };

export default function SettingsPage() {
  return <Suspense><RoadmapScreen><SettingsRoute /></RoadmapScreen></Suspense>;
}

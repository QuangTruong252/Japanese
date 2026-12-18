import { Suspense } from 'react';
import { RoadmapScreen } from '@/components/roadmap/integration/Screen';
import { SummaryRoute } from '@/components/roadmap/integration/SummaryRoute';

export const metadata = { title: 'Tự kiểm tra tuần · MaiPace' };

export default async function SummaryPage({ params }: { params: Promise<{ tuan: string }> }) {
  const { tuan } = await params;
  return <Suspense><RoadmapScreen><SummaryRoute week={/^\d{1,2}$/.test(tuan) ? Number(tuan) : 0} /></RoadmapScreen></Suspense>;
}

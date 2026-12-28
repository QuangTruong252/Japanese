'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { RoadmapRoot } from '@/components/roadmap/Root';
import { previewAllowed } from '@/lib/roadmap-preview-catalog';

const PreviewGate = process.env.NODE_ENV === 'production' ? null
  : dynamic(() => import('./PreviewGate'), { ssr: false });

export function RoadmapScreen({ children }: { children: ReactNode }) {
  const params = useSearchParams();
  if (PreviewGate && previewAllowed() && params.has('scenario')) {
    return <PreviewGate params={params}>{children}</PreviewGate>;
  }
  return <RoadmapRoot>{children}</RoadmapRoot>;
}

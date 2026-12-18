'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { RoadmapRoot } from '@/components/roadmap/Root';
import { previewAllowed } from '@/lib/roadmap-preview-catalog';

// Điều kiện NODE_ENV được thay lúc build nên nhánh này và chunk Preview bị loại khỏi bản production.
const PreviewGate = process.env.NODE_ENV === 'production' ? null
  : dynamic(() => import('./PreviewGate'), { ssr: false });

/** Khung của mọi màn Lộ trình: dữ liệu thật, hoặc dữ liệu thử khi link có scenario (chỉ ngoài production). */
export function RoadmapScreen({ children }: { children: ReactNode }) {
  const params = useSearchParams();
  if (PreviewGate && previewAllowed() && params.has('scenario')) {
    return <PreviewGate params={params}>{children}</PreviewGate>;
  }
  return <RoadmapRoot>{children}</RoadmapRoot>;
}

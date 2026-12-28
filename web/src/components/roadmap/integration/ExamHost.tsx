'use client';

import { useEffect, useRef, useState } from 'react';
import { createExamPanel } from '@/components/roadmap/exams/ExamPanel';
import type { ExamPanelProps } from '@/components/roadmap/Provider';
import type { Day, Work } from '@/lib/roadmap-contract';
import type { ExamContext } from '@/lib/roadmap-exams';

type Props = ExamPanelProps & {
  enrollmentId: string; week: number; originalDay: Day; tentative: boolean;
  work: readonly Work[]; reload: () => void;
};

export function ExamHost({ enrollmentId, week, originalDay, tentative, work, reload, ...panel }: Props) {
  const live = useRef({ work, reload });
  useEffect(() => { live.current = { work, reload }; });
  const [ctx] = useState<ExamContext>(() => ({
    enrollmentId, week, originalDay, tentative, newRequestId: () => crypto.randomUUID(),
    get work() { return live.current.work; },
    reload: () => live.current.reload(),
  }));
  const [Panel] = useState(() => createExamPanel(ctx));
  return <Panel {...panel} />;
}

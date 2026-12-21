'use client';

import { Suspense, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import { VocabLearningFlow, type VocabLearningFlowProps } from '@/components/vocab/VocabLearningFlow';
import { readVocabDraftRaw, subscribeVocabDraft } from '@/lib/vocab-draft';
import { roadmapBridge } from '@/lib/roadmap-bridge';
import { FreeDraftChoice, RoadmapBlocked, RoadmapLoading, useRoadmapGate, workQuery } from './RoadmapGate';

/**
 * Cổng của trang từ vựng. Query đọc qua useSearchParams (đổi theo điều hướng trong cùng trang) và
 * Suspense giữ trang prerender tĩnh. Không có ?work thì luồng tự do như cũ; `?work=` rỗng hoặc lặp
 * và link sai không bao giờ mở luồng tự do.
 */
export function VocabWorkEntry(props: Omit<VocabLearningFlowProps, 'roadmap'>) {
  return (
    <Suspense fallback={<RoadmapLoading />}>
      <VocabWorkGate {...props} />
    </Suspense>
  );
}

function VocabWorkGate(props: Omit<VocabLearningFlowProps, 'roadmap'>) {
  const params = useSearchParams();
  const workId = workQuery(params);
  const { gate, retry } = useRoadmapGate(workId, { mode: 'vocab', lesson: props.lessonNumber });
  const freeDraft = useSyncExternalStore(
    subscribeVocabDraft, () => readVocabDraftRaw(props.lessonNumber), () => null,
  );
  const [skippedFor, setSkippedFor] = useState<string | null>(null);
  const skipFree = skippedFor === workId;

  if (gate.status === 'none') {
    const prefix = `vocab-${String(props.lessonNumber).padStart(2, '0')}-`;
    // Chỉ nhận từ của đúng bài này; link sai thì bỏ qua và về bước chọn mặc định.
    const picked = (params.get('chon') ?? '').split(',').filter(id => id.startsWith(prefix));
    return <VocabLearningFlow {...props} initialPicked={picked} />;
  }
  if (gate.status === 'loading') return <RoadmapLoading />;
  if (gate.status === 'error') {
    return (
      <RoadmapBlocked
        failure={gate.failure}
        onRetry={retry}
        onDiscardDraft={workId ? () => { void roadmapBridge().discardWorkDrafts(workId).then(retry); } : undefined}
      />
    );
  }
  if (freeDraft && !skipFree) {
    return (
      <FreeDraftChoice
        freeHref={`/hoc/${props.lessonNumber}/tu-vung?tiep-tuc=1`}
        onContinue={() => setSkippedFor(workId)}
      />
    );
  }
  return (
    <VocabLearningFlow
      {...props}
      key={gate.admission.sessionId}
      roadmap={{ admission: gate.admission, bridge: gate.bridge }}
    />
  );
}

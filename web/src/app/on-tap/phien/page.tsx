'use client';

import { Suspense, useCallback, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SessionNotice, SessionSkeleton } from '@/components/practice/SessionFrame';
import { ReviewRunner } from '@/components/review/ReviewRunner';
import {
  FreeDraftChoice, RoadmapBlocked, RoadmapLoading, useRoadmapGate, workQuery,
} from '@/components/roadmap/bridge/RoadmapGate';
import { AUDIO_IMPORT_ENABLED } from '@/lib/features';
import { buildSession } from '@/lib/practice';
import { roadmapBridge } from '@/lib/roadmap-bridge';
import { buildRoadmapSession, questionTargets } from '@/lib/roadmap-bridge-session';
import { validatePracticeDraft } from '@/lib/practice-draft';
import { useDueQueue } from '@/lib/use-due-queue';
import { useJapaneseVoice } from '@/lib/use-question-pool';
import { useReviewDraft } from '@/lib/use-review-draft';
import type { AnswerResult, PracticeConfig, QuestionItem } from '@/types';

function ReviewSessionContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queue = useDueQueue();
  const hasVoice = useJapaneseVoice();
  const { draft } = useReviewDraft();

  const [batchKey, setBatchKey] = useState(0);

  // Có ?work thì phiên thuộc một việc Lộ trình: kiểm trước, rồi chỉ hỏi đúng tập đích còn lại.
  // `?work=` rỗng hoặc lặp là link hỏng, không phải phiên tự do: gate chặn nó.
  const workId = workQuery(searchParams);
  const { gate, retry: retryGate } = useRoadmapGate(workId, { mode: 'due' });
  const admission = gate.status === 'ready' ? gate.admission : null;
  // Phiên chỉ thuộc về đúng định danh đã dựng nó: đổi hoặc bỏ ?work thì câu hỏi và kết quả cũ không được giữ lại.
  const sessionKey = workId === null ? 'free' : admission ? `roadmap:${admission.work.id}:${admission.sessionId}` : null;
  const [freeDraftSkippedFor, setFreeDraftSkippedFor] = useState<string | null>(null);
  const awaitingChoice = gate.status === 'ready' && draft !== null && freeDraftSkippedFor !== sessionKey;

  const audioKeys = useMemo(() => new Set(hasVoice ? ['tts'] : []), [hasVoice]);

  const [stored, setSession] = useState<{
    key: string;
    resumeCommit?: boolean;
    questions: QuestionItem[];
    config: PracticeConfig;
    initialIndex: number;
    initialResults: AnswerResult[];
    initialDuration: number;
    initialSessionId?: string;
  } | null>(null);

  const session = stored && stored.key === sessionKey ? stored : null;
  const ready = !queue.loading && hasVoice !== null;

  // Khởi tạo phiên từ bản nháp (nếu có yêu cầu resume hoặc nháp đang dở) hoặc tạo lô mới
  // Lỗi tải dữ liệu bài không được chốt thành phiên rỗng (sẽ hiện "không còn mục nào" dù mục vẫn đến hạn).
  const roadmapReady = gate.status === 'none' || (admission !== null && !awaitingChoice);
  if (ready && !queue.error && session === null && roadmapReady && sessionKey !== null) {
    const shouldResume =
      draft !== null && (searchParams.get('resume') === '1' || draft.results.length > 0);

    if (admission) {
      const owed = new Set(admission.launch.targetIds);
      const saved = validatePracticeDraft(admission.draft?.payload, { retargetConjugation: false });
      const config = { ...queue.config, questionCount: owed.size };
      // Nháp cùng việc và cùng resumeKey vẫn dùng được khi mã phiên đổi (đối soát tăng phiên bản); chỉ cần mọi câu còn thuộc tập nợ.
      if (saved && saved.questions.every((q) => questionTargets(q).every((id) => owed.has(id)))) {
        setSession({
          key: sessionKey,
          resumeCommit: saved.pendingCommit === true,
          questions: saved.questions,
          config: saved.config ?? config,
          initialIndex: saved.currentIndex,
          initialResults: saved.results,
          initialDuration: saved.elapsedSec,
          initialSessionId: admission.sessionId,
        });
      } else {
        const { questions } = buildRoadmapSession(queue.questions, config, audioKeys, owed);
        setSession({
          key: sessionKey,
          questions, config, initialIndex: 0, initialResults: [], initialDuration: 0,
          initialSessionId: admission.sessionId,
        });
      }
    } else if (shouldResume && draft) {
      setSession({
        key: sessionKey,
        questions: draft.questions,
        config: draft.config ?? queue.config,
        initialIndex: draft.currentIndex,
        initialResults: draft.results,
        initialDuration: draft.elapsedSec,
        initialSessionId: draft.sessionId,
      });
    } else if (queue.sessionTargetIds.size > 0) {
      const { questions } = buildSession(
        queue.questions,
        queue.config,
        audioKeys,
        queue.sessionTargetIds,
      );
      setSession({
        key: sessionKey,
        questions,
        config: queue.config,
        initialIndex: 0,
        initialResults: [],
        initialDuration: 0,
      });
    } else {
      setSession({
        key: sessionKey,
        questions: [],
        config: queue.config,
        initialIndex: 0,
        initialResults: [],
        initialDuration: 0,
      });
    }
  }

  const handleStartNextBatch = useCallback(() => {
    setSession(null);
    setBatchKey((k) => k + 1);
  }, []);

  if (gate.status === 'error') {
    return (
      <RoadmapBlocked
        failure={gate.failure}
        onRetry={retryGate}
        onDiscardDraft={workId ? () => { void roadmapBridge().discardWorkDrafts(workId).then(retryGate); } : undefined}
      />
    );
  }
  if (gate.status === 'loading') return <RoadmapLoading />;
  if (awaitingChoice) {
    return <FreeDraftChoice freeHref="/on-tap/phien?resume=1" onContinue={() => setFreeDraftSkippedFor(sessionKey)} />;
  }

  if (queue.error) {
    return (
      <SessionNotice message="Không tải được câu hỏi.">
        <Button size="quiz" className="w-full font-semibold" onClick={queue.retry}>
          Thử lại
        </Button>
        <Button size="quiz" variant="outline" className="w-full" onClick={() => router.push('/on-tap')}>
          Về trang ôn tập
        </Button>
      </SessionNotice>
    );
  }

  if (!ready || session === null) {
    return <SessionSkeleton />;
  }

  // Không dựng được câu nào: nói rõ lý do và KHÔNG ghi gì — dueAt của các mục giữ nguyên.
  if (session.questions.length === 0 && admission) {
    return (
      <SessionNotice message="Các mục của việc này chưa tạo được câu hỏi trên máy này. Việc giữ nguyên, chưa ghi nhận gì.">
        <Button size="quiz" className="w-full font-semibold" onClick={() => router.push('/')}>
          Về Hôm nay
          <ArrowRight aria-hidden="true" />
        </Button>
      </SessionNotice>
    );
  }
  if (session.questions.length === 0) {
    const hasAudioBlock = !hasVoice && queue.sessionTargetIds.size > 0;
    const message =
      queue.sessionTargetIds.size === 0
        ? 'Không còn mục nào đến hạn ôn tập lúc này.'
        : hasAudioBlock
          ? 'Các mục đến hạn chỉ có câu dạng nghe, nhưng máy chưa có giọng tiếng Nhật (ja-JP). Hạn ôn của chúng giữ nguyên.'
          : 'Các mục đến hạn không tạo được câu hỏi nào trên máy này. Hạn ôn của chúng giữ nguyên.';
    return (
      <SessionNotice message={message}>
        {AUDIO_IMPORT_ENABLED && hasAudioBlock && (
          <Button size="quiz" variant="outline" className="w-full" onClick={() => router.push('/cai-dat/audio')}>
            Cài đặt âm thanh
          </Button>
        )}
        <Button size="quiz" className="w-full font-semibold" onClick={() => router.push('/on-tap')}>
          Về trang ôn tập
          <ArrowRight aria-hidden="true" />
        </Button>
        <Button size="quiz" variant="ghost" className="w-full" onClick={() => router.push('/')}>
          Về Bảng tin
        </Button>
      </SessionNotice>
    );
  }

  return (
    <ReviewRunner
      key={`${batchKey}:${session.key}`}
      resumeCommit={session.resumeCommit}
      questions={session.questions}
      config={session.config}
      initialIndex={session.initialIndex}
      initialResults={session.initialResults}
      initialDuration={session.initialDuration}
      initialSessionId={session.initialSessionId}
      reviewBatchSize={queue.reviewBatchSize}
      onStartNextBatch={handleStartNextBatch}
      allPoolQuestions={queue.questions}
      availableAudioKeys={audioKeys}
      dailyNewLimit={queue.dailyNewLimit}
      roadmap={admission && gate.status === 'ready' ? { admission, bridge: gate.bridge } : undefined}
    />
  );
}

export default function ReviewSessionPage() {
  return (
    <Suspense
      fallback={<SessionSkeleton />}
    >
      <ReviewSessionContent />
    </Suspense>
  );
}

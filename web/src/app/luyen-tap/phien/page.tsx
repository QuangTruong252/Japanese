'use client';

import { Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { PracticeRunner } from '@/components/practice/PracticeRunner';
import { SessionSkeleton } from '@/components/practice/SessionFrame';
import { draftMatchesMode, loadPracticeDraft } from '@/lib/practice-draft';
import type { PracticeConfig } from '@/types';

function ResumedSession() {
  const router = useRouter();
  // Đọc nháp MỘT lần khi mount, không subscribe nháp đang sống. Nháp ôn chỉ mở được ở /on-tap/phien.
  const [draft] = useState(() => {
    const saved = loadPracticeDraft();
    return draftMatchesMode(saved, 'lesson') ? saved : null;
  });

  useEffect(() => {
    if (!draft || draft.questions.length === 0) {
      router.replace('/luyen-tap');
    }
  }, [draft, router]);

  if (!draft || draft.questions.length === 0) {
    return <SessionSkeleton />;
  }

  const resumeConfig: PracticeConfig = draft.config ?? {
    mode: 'lesson',
    lessons: [...new Set(draft.questions.map((q) => q.lesson))].sort((a, b) => a - b),
    maxLearnedLesson: Math.max(0, ...draft.questions.map((q) => q.lesson)),
    selectedTypes: [...new Set(draft.questions.map((q) => q.type))],
    questionCount: draft.questions.length,
  };

  return (
    <PracticeRunner
      questions={draft.questions}
      config={resumeConfig}
      initialIndex={draft.currentIndex}
      initialResults={draft.results}
      initialDuration={draft.elapsedSec}
      initialSessionId={draft.sessionId}
    />
  );
}

function PracticeSessionContent() {
  const searchParams = useSearchParams();
  const resumeToken = searchParams.get('resume');

  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  if (!mounted) {
    return <SessionSkeleton />;
  }

  // Mọi nơi mở phiên đều ghi nháp trước, nên phiên sống qua tải lại trang (iOS tự nạp lại tab, hoặc mất mạng).
  // Token resume đổi => remount runner sạch (làm lại câu sai).
  return <ResumedSession key={resumeToken ?? 'draft'} />;
}

export default function PracticeSessionPage() {
  return (
    <Suspense fallback={<SessionSkeleton />}>
      <PracticeSessionContent />
    </Suspense>
  );
}

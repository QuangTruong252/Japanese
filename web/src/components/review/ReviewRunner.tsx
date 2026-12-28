'use client';

import { filledAnswer } from '@/lib/prompt-lines';
import { representativeResult } from '@/lib/matching-feedback';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { QuestionCloze } from '@/components/practice/QuestionCloze';
import { QuestionListening } from '@/components/practice/QuestionListening';
import { QuestionMatching } from '@/components/practice/QuestionMatching';
import { QuestionMc } from '@/components/practice/QuestionMc';
import { QuestionReorder } from '@/components/practice/QuestionReorder';
import { SessionResult } from '@/components/practice/SessionResult';
import {
  FeedbackPanel,
  KeyHints,
  PauseLayer,
  QuestionPrompt,
  SessionHeader,
  SessionShell,
} from '@/components/practice/SessionFrame';
import { RoadmapReturn } from '@/components/roadmap/bridge/RoadmapGate';
import { createOnce } from '@/lib/once';
import { db } from '@/lib/db';
import { answeredQuestionIds, summarizeIncorrect, summarizeSession, targetLesson } from '@/lib/practice';
import {
  clearPracticeDraft,
  PRACTICE_DRAFT_VERSION,
  savePracticeDraft,
  shouldAdvanceOnKey,
  shouldSaveDraftOnAnswer,
} from '@/lib/practice-draft';
import { savePracticeSession } from '@/lib/practice-write';
import type { Admission, RoadmapBridge } from '@/lib/roadmap-bridge';
import { describeNextReviews, resolveNextBatchPlan, type NextBatchPlanResult } from '@/lib/review-queue';
import { DEFAULT_SETTINGS } from '@/lib/settings';
import type {
  AnswerResult,
  PracticeConfig,
  PracticeSession,
  QuestionItem,
  ReviewItem,
} from '@/types';

export interface ReviewRunnerProps {
  questions: QuestionItem[];
  config: PracticeConfig;
  initialIndex?: number;
  initialResults?: AnswerResult[];
  initialDuration?: number;
  initialSessionId?: string;
  reviewBatchSize: number;
  onStartNextBatch: () => void;
  allPoolQuestions?: QuestionItem[];
  availableAudioKeys?: Set<string>;
  dailyNewLimit?: number;
  /** Nháp đã trả lời hết, chỉ còn chốt (reload hoặc lỗi ghi lần trước): vào thẳng màn lưu, không hỏi lại. */
  resumeCommit?: boolean;
  /** Phiên của một việc Lộ trình: ghi nguyên tử qua cầu, nháp riêng, không đụng nháp tự do. */
  roadmap?: { admission: Admission; bridge: RoadmapBridge };
}

export function ReviewRunner({
  questions,
  config,
  initialIndex = 0,
  initialResults = [],
  initialDuration = 0,
  initialSessionId,
  reviewBatchSize,
  onStartNextBatch,
  allPoolQuestions,
  availableAudioKeys,
  dailyNewLimit,
  resumeCommit = false,
  roadmap,
}: ReviewRunnerProps) {
  const router = useRouter();
  const [sessionId] = useState(() => initialSessionId ?? crypto.randomUUID());

  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [allResults, setAllResults] = useState<AnswerResult[]>(initialResults);
  const [answered, setAnswered] = useState(false);
  const [lastResult, setLastResult] = useState<AnswerResult | null>(null);

  const [sessionDuration, setSessionDuration] = useState(initialDuration);
  const [isPaused, setIsPaused] = useState(false);
  const [isFinished, setIsFinished] = useState(resumeCommit && Boolean(roadmap) && initialResults.length > 0);
  const [exitError, setExitError] = useState<string | null>(null);
  const [savedSession, setSavedSession] = useState<PracticeSession | null>(null);
  const [nextReviewLine, setNextReviewLine] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveConflict, setSaveConflict] = useState(false);
  const [exitDialogOpen, setExitDialogOpen] = useState(false);
  // Focus mặc định của dialog thoát nằm ở nút đầu tiên ("Bỏ phiên"); Esc rồi Space sẽ xóa phiên. Đặt focus vào nút an toàn.
  const keepGoingRef = useRef<HTMLButtonElement>(null);
  const [nextBatchPlan, setNextBatchPlan] = useState<NextBatchPlanResult | null>(null);
  const [roadmapLeft, setRoadmapLeft] = useState(0);
  const homeHref = roadmap ? '/' : '/on-tap';

  // Nháp giữa phiên: Lộ trình giữ riêng theo lần tham gia và resumeKey; phiên tự do giữ nháp chung.
  const persistDraft = useCallback((index: number, results: AnswerResult[], pendingCommit = false): boolean => {
    const draft = {
      version: PRACTICE_DRAFT_VERSION,
      sessionId,
      questions,
      currentIndex: index,
      results,
      elapsedSec: sessionDuration,
      savedAt: Date.now(),
      config,
      ...(pendingCommit ? { pendingCommit: true } : {}),
    };
    if (!roadmap) return savePracticeDraft(draft);
    return roadmap.bridge.saveDraft(roadmap.admission, {
      targetIds: roadmap.admission.launch.targetIds,
      position: index,
      answers: results.map((r) => ({ targetId: r.targetId, answer: r.userAnswer ?? (r.isCorrect ? '1' : '0') })),
      payload: draft,
    });
  }, [config, questions, roadmap, sessionDuration, sessionId]);

  const saveOnceRef = useRef(createOnce<void>());
  const savedSessionRef = useRef<PracticeSession | null>(null);

  // Đo thời gian làm bài của từng câu không tính lúc tạm dừng
  const questionActiveMsRef = useRef<number>(0);
  const lastResumeTimeRef = useRef<number | null>(null);

  const currentQuestion = questions[currentIndex];

  useEffect(() => {
    router.prefetch('/on-tap');
    router.prefetch('/');
    router.prefetch('/on-tap/diem-yeu');
  }, [router]);

  const pauseQuestionTimer = useCallback(() => {
    if (lastResumeTimeRef.current !== null) {
      questionActiveMsRef.current += performance.now() - lastResumeTimeRef.current;
      lastResumeTimeRef.current = null;
    }
  }, []);

  const resumeQuestionTimer = useCallback(() => {
    lastResumeTimeRef.current = performance.now();
  }, []);

  const startQuestionTimer = useCallback(() => {
    questionActiveMsRef.current = 0;
    lastResumeTimeRef.current = performance.now();
  }, []);

  const getQuestionElapsedMs = useCallback(() => {
    let total = questionActiveMsRef.current;
    if (lastResumeTimeRef.current !== null) {
      total += performance.now() - lastResumeTimeRef.current;
    }
    return Math.max(1, Math.round(total));
  }, []);

  useEffect(() => {
    startQuestionTimer();
  }, [startQuestionTimer]);

  // Đồng hồ tổng phiên: dừng cả khi dialog thoát đang mở
  useEffect(() => {
    if (isFinished || isPaused || answered || exitDialogOpen) return;
    const timer = setInterval(() => {
      setSessionDuration((d) => d + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isFinished, isPaused, answered, exitDialogOpen]);

  const togglePause = useCallback(() => {
    if (answered || isFinished) return;
    setIsPaused((prev) => {
      const next = !prev;
      if (next) {
        pauseQuestionTimer();
      } else {
        resumeQuestionTimer();
      }
      return next;
    });
  }, [answered, isFinished, pauseQuestionTimer, resumeQuestionTimer]);

  const lessonByTargetId = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of questions) {
      map.set(q.targetId, targetLesson(q));
      // Câu ghép cặp chấm từng cặp: mỗi cặp cũng cần bài của nó khi tạo lịch ôn mới.
      for (const pair of q.pairs ?? []) if (!map.has(pair.targetId)) map.set(pair.targetId, q.lesson);
    }
    return map;
  }, [questions]);

  // Ghi kết quả vào Dexie (nguyên tử) và tính toán chính xác lô tiếp theo (hàm thuần)
  const saveResults = useCallback(
    async (resultsToSave: AnswerResult[]) => {
      setSaveError(null);
      setSaveConflict(false);
      try {
        await saveOnceRef.current(async () => {
          let session = savedSessionRef.current;
          let reviewItems: ReviewItem[] = [];

          if (!session) {
            const input = {
              questions,
              config,
              results: resultsToSave,
              lessonByTargetId,
              durationSeconds: sessionDuration,
            };
            if (roadmap) {
              const saved = await roadmap.bridge.commitDue(roadmap.admission, input);
              if (!saved.ok) {
                // Thử lại cùng yêu cầu không giải được xung đột, nên nút Thử lại chuyển thành tải lại trang.
                setSaveConflict(saved.code === 'conflict');
                throw new Error(
                  saved.code === 'conflict'
                    ? 'Việc này vừa thay đổi ở nơi khác. Bấm Thử lại để tải lại trang và xem tiến độ mới.'
                    : 'Chưa lưu được kết quả vào máy. Hãy thử lại; kết quả của phiên này chưa được ghi nhận.',
                );
              }
              session = saved.value.session;
              reviewItems = saved.value.reviewItems;
              const covered = new Set([...saved.value.work.completedIds, ...saved.value.work.exemptIds]);
              setRoadmapLeft(saved.value.work.targetIds.filter((id) => !covered.has(id)).length);
            } else {
              const res = await savePracticeSession({ ...input, sessionId });
              session = res.session;
              reviewItems = res.reviewItems;
            }
            savedSessionRef.current = session;
            setSavedSession(session);
          }

          const now = new Date();
          if (reviewItems.length > 0) {
            setNextReviewLine(describeNextReviews(reviewItems.map((r: ReviewItem) => r.dueAt), now));
          }

          // Việc Lộ trình tự chốt: lô kế do Hôm nay quyết định, không tính lô ôn tự do ở đây.
          if (roadmap) return;

          // Tính toán lô tiếp theo bằng resolveNextBatchPlan
          // (khớp 100% logic useDueQueue/planReviewBatch, tính cả newTargetIds và lọc audio/câu hỏi hợp lệ)
          const allItems = await db.reviewItems.toArray();
          const nextPlan = resolveNextBatchPlan({
            allReviewItems: allItems,
            poolQuestions: allPoolQuestions ?? questions,
            dailyNewLimit: dailyNewLimit ?? DEFAULT_SETTINGS.dailyNewLimit,
            reviewBatchSize,
            now,
            availableAudioKeys: availableAudioKeys ?? new Set(['tts']),
            config,
          });
          setNextBatchPlan(nextPlan);

          clearPracticeDraft();
        });
      } catch (err) {
        setSaveError(
          err instanceof Error
            ? err.message
            : 'Không thể lưu kết quả phiên ôn tập vào bộ nhớ máy.',
        );
      }
    },
    [
      config,
      sessionId,
      roadmap,
      lessonByTargetId,
      sessionDuration,
      allPoolQuestions,
      questions,
      dailyNewLimit,
      reviewBatchSize,
      availableAudioKeys,
    ],
  );

  const handleAnswer = useCallback(
    (results: AnswerResult[]) => {
      if (answered || isPaused || exitDialogOpen) return;
      if (results.length === 0) {
        if (currentIndex + 1 < questions.length) {
          const next = currentIndex + 1;
          persistDraft(next, allResults);
          setCurrentIndex(next);
          setLastResult(null);
          startQuestionTimer();
        } else if (allResults.length > 0) {
          pauseQuestionTimer();
          if (roadmap) persistDraft(currentIndex, allResults, true);
          setIsFinished(true);
          void saveResults(allResults);
        } else {
          if (roadmap) roadmap.bridge.discardDraft(roadmap.admission.enrollment.id, roadmap.admission.launch.resumeKey);
          else clearPracticeDraft();
          router.replace(homeHref);
        }
        return;
      }
      pauseQuestionTimer();

      const elapsedMs = getQuestionElapsedMs();
      const questionId = questions[currentIndex]?.id;
      const measured = (results.length === 1 ? [{ ...results[0]!, elapsedMs }] : results).map(
        (r) => ({ ...r, questionId }),
      );

      const nextResults = [...allResults, ...measured];
      setAllResults(nextResults);
      setLastResult(representativeResult(measured) ?? null);
      setAnswered(true);

      if (shouldSaveDraftOnAnswer(currentIndex, questions.length)) {
        persistDraft(currentIndex + 1, nextResults);
      } else if (roadmap) {
        // Câu cuối của việc Lộ trình: giữ đủ kết quả ở trạng thái chờ chốt để reload hoặc lỗi ghi không mất gì.
        persistDraft(currentIndex, nextResults, true);
      }
    },
    [
      answered,
      isPaused,
      exitDialogOpen,
      pauseQuestionTimer,
      getQuestionElapsedMs,
      allResults,
      currentIndex,
      questions,
      persistDraft,
      roadmap,
      startQuestionTimer,
      saveResults,
      router,
      homeHref,
    ],
  );

  const handleNext = useCallback(() => {
    if (!answered || isFinished) return;

    if (currentIndex + 1 < questions.length) {
      const nextIdx = currentIndex + 1;
      setCurrentIndex(nextIdx);
      setAnswered(false);
      setLastResult(null);
      startQuestionTimer();
    } else {
      setIsFinished(true);
      void saveResults(allResults);
    }
  }, [
    answered,
    isFinished,
    currentIndex,
    questions.length,
    startQuestionTimer,
    saveResults,
    allResults,
  ]);

  // Phím tắt: Escape mở dialog thoát, Space sang câu tiếp khi đã trả lời
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;

      if (e.key === 'Escape') {
        e.preventDefault();
        if (!answered && !isPaused) {
          pauseQuestionTimer();
        }
        setExitDialogOpen(true);
        return;
      }

      if (e.ctrlKey || e.altKey || e.metaKey) return;

      if (
        shouldAdvanceOnKey({
          key: e.key,
          code: e.code,
          targetTag: target?.tagName,
          answered,
          isFinished,
          exitDialogOpen,
        })
      ) {
        e.preventDefault();
        handleNext();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [answered, exitDialogOpen, isFinished, isPaused, pauseQuestionTimer, handleNext]);

  // Câu sai và câu trả lời theo từng câu (một từ có thể nằm ở nhiều câu)
  const { incorrectQuestions, userAnswers, matchingMistakes } = useMemo(
    () => summarizeIncorrect(questions, allResults),
    [questions, allResults],
  );

  const handleSaveAndExit = () => {
    setExitDialogOpen(false);
    if (answered && currentIndex + 1 >= questions.length) {
      handleNext();
      return;
    }
    const resumeIndex = answered ? currentIndex + 1 : currentIndex;
    // Không điều hướng khi nháp chưa lưu được: rời đi lúc này là mất tiến độ mà người học tưởng đã lưu.
    if (!persistDraft(resumeIndex, allResults)) {
      setExitError('Chưa lưu được tiến độ vào máy (bộ nhớ có thể đã đầy). Phiên vẫn còn ở đây, hãy làm tiếp hoặc thử lưu lại.');
      if (!answered && !isPaused) resumeQuestionTimer();
      return;
    }
    router.push(homeHref);
  };

  const handleDiscardAndExit = () => {
    if (roadmap) roadmap.bridge.discardDraft(roadmap.admission.enrollment.id, roadmap.admission.launch.resumeKey);
    else clearPracticeDraft();
    setExitDialogOpen(false);
    router.push(homeHref);
  };

  const handleCancelExit = () => {
    setExitDialogOpen(false);
    setExitError(null);
    if (!answered && !isPaused) {
      resumeQuestionTimer();
    }
  };

  // Nháp chờ chốt: tự thử ghi lại ngay khi vào, cùng kết quả và cùng dấu vân tay lần trước.
  const resumedRef = useRef(false);
  useEffect(() => {
    if (!isFinished || !resumeCommit || resumedRef.current) return;
    resumedRef.current = true;
    void saveResults(allResults);
  }, [isFinished, resumeCommit, saveResults, allResults]);

  // Màn hình kết quả sau khi hoàn thành lô ôn (Finding 7)
  if (isFinished) {
    const displaySession: PracticeSession =
      savedSession ?? summarizeSession(config, allResults, sessionDuration);
    const hasMore = nextBatchPlan ? nextBatchPlan.hasMore : false;
    const isPlanLoading = savedSession === null || (!roadmap && nextBatchPlan === null);

    return (
      <>
      <SessionResult
        session={displaySession}
        incorrectQuestions={incorrectQuestions}
        saveError={saveError}
        onRetrySave={() => (saveConflict ? window.location.reload() : void saveResults(allResults))}
        mode="due"
        nextReviewLine={nextReviewLine}
        userAnswers={userAnswers}
        matchingMistakes={matchingMistakes}
        config={config}
        completedQuestionIds={answeredQuestionIds(questions, allResults)}
        hasMoreDue={!isPlanLoading && hasMore}
        onContinueReview={onStartNextBatch}
        isPlanLoading={isPlanLoading}
        blockedReason={nextBatchPlan?.blockedReason}
        roadmap={roadmap ? { committed: savedSession !== null, remaining: roadmapLeft } : undefined}
        notice={roadmap && savedSession ? <RoadmapReturn remaining={roadmapLeft} /> : undefined}
      />
      </>
    );
  }

  if (!currentQuestion) return null;

  const renderQuestionComponent = () => {
    switch (currentQuestion.type) {
      case 'mc':
        return (
          <QuestionMc
            key={currentQuestion.id}
            question={currentQuestion}
            answered={answered}
            onAnswer={handleAnswer}
            paused={isPaused || exitDialogOpen}
          />
        );
      case 'cloze':
        return (
          <QuestionCloze
            key={currentQuestion.id}
            question={currentQuestion}
            answered={answered}
            onAnswer={handleAnswer}
            paused={isPaused || exitDialogOpen}
          />
        );
      case 'reorder':
        return (
          <QuestionReorder
            key={currentQuestion.id}
            question={currentQuestion}
            answered={answered}
            onAnswer={handleAnswer}
            paused={isPaused || exitDialogOpen}
          />
        );
      case 'matching':
        // Chỉ việc Lộ trình dựng câu ghép cặp (từng cặp là một mục nợ); ôn tự do đã lọc dạng này khỏi lô.
        return (
          <QuestionMatching
            key={currentQuestion.id}
            question={currentQuestion}
            answered={answered}
            onAnswer={handleAnswer}
            paused={isPaused || exitDialogOpen}
          />
        );
      case 'listening':
        return (
          <QuestionListening
            key={currentQuestion.id}
            question={currentQuestion}
            answered={answered}
            onAnswer={handleAnswer}
            paused={isPaused || exitDialogOpen}
          />
        );
      default:
        return null;
    }
  };

  return (
    <SessionShell>
      {exitError && <p role="alert" className="px-4 py-2 text-sm text-destructive">{exitError}</p>}
      {/* Thông báo tiếp cận cho Screen Reader */}
      <div role="status" className="sr-only">
        {`Câu ${currentIndex + 1} trên ${questions.length}`}
      </div>

      <SessionHeader
        regionLabel="Ôn tập theo lịch"
        exitLabel="Tạm dừng hoặc thoát phiên ôn tập"
        onExit={() => {
          pauseQuestionTimer();
          setExitDialogOpen(true);
        }}
        index={currentIndex}
        total={questions.length}
        progress={(currentIndex + 1) / questions.length}
        duration={sessionDuration}
        isPaused={isPaused}
        pauseLabel={isPaused ? 'Tiếp tục bấm giờ' : 'Tạm dừng bấm giờ'}
        pauseDisabled={answered}
        onTogglePause={togglePause}
      />

      <KeyHints
        items={[
          ...(currentQuestion.type === 'mc' ? [{ keys: '1–4', label: 'Chọn đáp án' }] : []),
          { keys: 'Enter', label: 'Tiếp' },
        ]}
      />

      <div className="relative flex min-h-0 flex-1 flex-col">
        {isPaused && (
          <PauseLayer title="Đang tạm dừng phiên ôn tập" resumeLabel="Tiếp tục ôn" onResume={togglePause} />
        )}

        {/* Chỉ vùng câu hỏi cuộn khi tràn; khối phản hồi luôn nằm dưới cùng */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden py-2">
          {/* Tạm dừng: câu vẫn mounted để giữ chữ đang gõ; inert chặn focus và chạm xuyên lớp phủ */}
          <section
            aria-label="Nội dung câu hỏi"
            key={currentQuestion.id}
            inert={isPaused}
            className="my-auto lg:my-0 lg:mt-[12vh] w-full space-y-6 py-2"
          >
            <QuestionPrompt question={currentQuestion} filled={answered ? filledAnswer(currentQuestion.answer) : undefined} />
            {renderQuestionComponent()}
          </section>
        </div>

        {answered && lastResult && (
          <FeedbackPanel
            question={currentQuestion}
            result={lastResult}
            isLast={currentIndex + 1 >= questions.length}
            onNext={handleNext}
          />
        )}
      </div>

      {/* Hộp thoại xác nhận thoát phiên */}
      <AlertDialog open={exitDialogOpen} onOpenChange={setExitDialogOpen}>
        <AlertDialogContent initialFocus={keepGoingRef}>
          <AlertDialogHeader>
            <AlertDialogTitle>Tạm dừng hoặc thoát phiên ôn tập?</AlertDialogTitle>
            <AlertDialogDescription>
              Bạn có thể lưu lại tiến độ để ôn tiếp sau, hoặc bỏ phiên để xóa tiến trình dở.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {/* Bỏ phiên tách khỏi cặp chính: cuối cột trên mobile, sát trái trên desktop */}
          <AlertDialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              size="quiz"
              className="w-full text-destructive hover:bg-destructive/10 hover:text-destructive sm:mr-auto sm:w-auto"
              onClick={handleDiscardAndExit}
            >
              Bỏ phiên
            </Button>
            <AlertDialogCancel
              ref={keepGoingRef}
              size="quiz"
              className="w-full sm:w-auto"
              onClick={handleCancelExit}
            >
              Tiếp tục làm
            </AlertDialogCancel>
            <AlertDialogAction
              size="quiz"
              className="w-full sm:w-auto"
              onClick={handleSaveAndExit}
            >
              Lưu và học tiếp sau
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SessionShell>
  );
}

'use client';

import { filledAnswer } from '@/lib/prompt-lines';
import { representativeResult } from '@/lib/matching-feedback';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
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
import { QuestionCloze } from './QuestionCloze';
import { QuestionListening } from './QuestionListening';
import { QuestionMatching } from './QuestionMatching';
import { QuestionMc } from './QuestionMc';
import { QuestionMultiFill } from './QuestionMultiFill';
import { QuestionReorder } from './QuestionReorder';
import type { DialogueBlankState } from './PromptDialogue';
import { SessionResult } from './SessionResult';
import { FeedbackPanel, KeyHints, PauseLayer, QuestionPrompt, SessionHeader, SessionShell } from './SessionFrame';
import { lessonSetHref } from '@/lib/lesson-set-core';
import { WEEK0_HREF } from '@/lib/week0-storage';
import { savePracticeSession } from '@/lib/practice-write';
import { createOnce } from '@/lib/once';
import { answeredQuestionIds, summarizeIncorrect, summarizeSession, targetLesson } from '@/lib/practice';
import { describeNextReviews } from '@/lib/review-queue';
import {
  clearPracticeDraft,
  savePracticeDraft,
  PRACTICE_DRAFT_VERSION,
  shouldAdvanceOnKey,
} from '@/lib/practice-draft';
import type {
  AnswerResult,
  PracticeConfig,
  PracticeSession,
  QuestionItem,
} from '@/types';

export function PracticeRunner({
  questions,
  config,
  initialIndex = 0,
  initialResults = [],
  initialDuration = 0,
  initialSessionId,
}: {
  questions: QuestionItem[];
  config: PracticeConfig;
  initialIndex?: number;
  initialResults?: AnswerResult[];
  initialDuration?: number;
  initialSessionId?: string;
}) {
  const router = useRouter();
  const [sessionId] = useState(() => initialSessionId ?? crypto.randomUUID());

  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [allResults, setAllResults] = useState<AnswerResult[]>(initialResults);
  const [answered, setAnswered] = useState(false);
  const [lastResult, setLastResult] = useState<AnswerResult | null>(null);

  const [sessionDuration, setSessionDuration] = useState(initialDuration);
  const [isPaused, setIsPaused] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [savedSession, setSavedSession] = useState<PracticeSession | null>(null);
  const [nextReviewLine, setNextReviewLine] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [exitDialogOpen, setExitDialogOpen] = useState(false);
  const [multiState, setMultiState] = useState<{
    questionId: string | undefined;
    activeSlot: number;
    selected: Record<number, string>;
  }>({ questionId: undefined, activeSlot: 0, selected: {} });
  // Focus mặc định của dialog thoát nằm ở nút đầu tiên ("Bỏ phiên"); Esc rồi Space sẽ xóa phiên. Đặt focus vào nút an toàn.
  const keepGoingRef = useRef<HTMLButtonElement>(null);
  const saveOnceRef = useRef(createOnce<void>());

  // Đo thời gian làm bài của từng câu không tính lúc tạm dừng (startedAtRef)
  const questionActiveMsRef = useRef<number>(0);
  const lastResumeTimeRef = useRef<number | null>(null);

  const currentQuestion = questions[currentIndex];
  // Phiên ôn và phiên luyện dùng chung toàn bộ khung này; chỉ khác nhãn và đường thoát.
  const isDue = config.mode === 'due';
  const isWeek0Test = config.source === 'tuan-0-test';
  // Bài kiểm tra Tuần 0 đo trình độ nên cũng không hiện đáp án giữa chừng, như kiểm tra chốt bài.
  const isCheckpoint = config.lessonSet?.part === 'checkpoint' || isWeek0Test;
  const exitHref = config.lessonSet
    ? lessonSetHref(config.lessonSet.lesson)
    : config.source === 'weak-points' ? '/on-tap/diem-yeu'
    : config.source === 'tuan-0' || isWeek0Test ? WEEK0_HREF
    : isDue ? '/on-tap' : '/luyen-tap';
  // Nút thoát điều hướng về trang trước: prefetch để thoát được cả khi đang mất mạng.
  useEffect(() => {
    router.prefetch(exitHref);
  }, [router, exitHref]);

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

  // Ghi nhận mốc thời gian bắt đầu câu đầu tiên (chỉ chạy khi mount)
  useEffect(() => {
    startQuestionTimer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Đồng hồ tổng phiên: tự dừng khi đã trả lời, đang tạm dừng hoặc dialog thoát đang mở
  useEffect(() => {
    if (isFinished || isPaused || answered || exitDialogOpen) return;
    const timer = setInterval(() => {
      setSessionDuration((d) => d + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isFinished, isPaused, answered, exitDialogOpen]);

  // Nút tạm dừng/tiếp tục bấm giờ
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

  // Ánh xạ targetId -> bài học (cho cả câu thường lẫn từng cặp của dạng matching)
  const lessonByTargetId = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of questions) {
      if (q.pairs && q.pairs.length > 0) {
        for (const p of q.pairs) {
          map.set(p.targetId, q.lesson);
        }
      }
      if (q.blanks && q.blanks.length > 0) {
        for (const b of q.blanks) {
          map.set(b.targetId, q.lesson);
        }
      }
      map.set(q.targetId, targetLesson(q));
    }
    return map;
  }, [questions]);

  // Ghi kết quả Dexie một transaction duy nhất
  const saveResults = useCallback(
    async (finalResults: AnswerResult[]) => {
      setSaveError(null);
      // Bấm "Thử lại" hai lần liền không được ghi hai phiên (FSRS áp hai lần)
      try {
        await saveOnceRef.current(async () => {
          const { session, reviewItems } = await savePracticeSession({
            questions,
            sessionId,
            config,
            results: finalResults,
            lessonByTargetId,
            durationSeconds: sessionDuration,
          });
          setSavedSession(session);
          setNextReviewLine(describeNextReviews(reviewItems.map((item) => item.dueAt), new Date()));
          // Kết thúc phiên thành công thì không còn gì để khôi phục: xóa nháp.
          clearPracticeDraft();
          // Kết quả bài kiểm tra Tuần 0 được chấm theo từng nhóm ở màn Tuần 0, không phải điểm tổng của phiên.
          if (isWeek0Test) router.replace(WEEK0_HREF);
        });
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Lỗi lưu phiên vào cơ sở dữ liệu');
      }
    },
    [config, lessonByTargetId, sessionDuration, questions, sessionId, isWeek0Test, router],
  );

  // Ghi nhận đáp án: PracticeRunner giữ đồng hồ và ghi đè elapsedMs khi results.length === 1
  const handleAnswer = useCallback(
    (results: AnswerResult[]) => {
      if (answered || isPaused || exitDialogOpen) return;
      if (results.length === 0) {
        if (currentIndex + 1 < questions.length) {
          const next = currentIndex + 1;
          setCurrentIndex(next);
          setLastResult(null);
          startQuestionTimer();
          savePracticeDraft({
            version: PRACTICE_DRAFT_VERSION,
            sessionId,
            questions,
            currentIndex: next,
            results: allResults,
            elapsedSec: sessionDuration,
            savedAt: Date.now(),
            config,
          });
        } else if (allResults.length > 0) {
          pauseQuestionTimer();
          setIsFinished(true);
          void saveResults(allResults);
        } else {
          clearPracticeDraft();
          router.replace(exitHref);
        }
        return;
      }
      pauseQuestionTimer();
      const elapsedMs = getQuestionElapsedMs();
      const currentQ = questions[currentIndex];
      const questionId = currentQ?.id;
      const isMultiFill = Boolean(currentQ?.blanks && currentQ.blanks.length > 1);
      const measured = (
        results.length === 1
          ? [{ ...results[0]!, elapsedMs }]
          : isMultiFill && results.length > 0
            ? results.map((r) => ({ ...r, elapsedMs: Math.max(1, Math.round(elapsedMs / results.length)) }))
            : results
      ).map((r) => ({ ...r, questionId }));

      const nextResults = [...allResults, ...measured];
      setAllResults(nextResults);

      // Kiểm tra chốt bài chấm ở cuối phiên, không hiện đáp án giữa chừng.
      if (isCheckpoint) {
        if (currentIndex + 1 < questions.length) {
          const next = currentIndex + 1;
          setCurrentIndex(next);
          setAnswered(false);
          setLastResult(null);
          startQuestionTimer();
          savePracticeDraft({
            version: PRACTICE_DRAFT_VERSION,
            sessionId,
            questions,
            currentIndex: next,
            results: nextResults,
            elapsedSec: sessionDuration,
            savedAt: Date.now(),
            config,
          });
        } else {
          setIsFinished(true);
          void saveResults(nextResults);
        }
        return;
      }

      setLastResult(representativeResult(measured) ?? null);
      setAnswered(true);

      // Cập nhật nháp sau mỗi câu trả lời (chỉ lưu khi chưa phải câu cuối)
      if (currentIndex + 1 < questions.length) {
        savePracticeDraft({
          version: PRACTICE_DRAFT_VERSION,
          sessionId,
          questions,
          currentIndex: currentIndex + 1,
          results: nextResults,
          elapsedSec: sessionDuration,
          savedAt: Date.now(),
          config,
        });
      }
    },
    [answered, isPaused, exitDialogOpen, pauseQuestionTimer, getQuestionElapsedMs, allResults, questions, currentIndex, sessionDuration, config, sessionId, isCheckpoint, startQuestionTimer, saveResults, router, exitHref],
  );

  // Sang câu tiếp theo hoặc kết thúc
  const handleNext = useCallback(() => {
    if (isFinished) return;
    if (currentIndex + 1 < questions.length) {
      const next = currentIndex + 1;
      setCurrentIndex(next);
      setAnswered(false);
      setLastResult(null);
      setIsPaused(false);
      startQuestionTimer();

      // Cập nhật nháp cho câu hỏi tiếp theo
      savePracticeDraft({
        version: PRACTICE_DRAFT_VERSION,
          sessionId,
        questions,
        currentIndex: next,
        results: allResults,
        elapsedSec: sessionDuration,
        savedAt: Date.now(),
        config,
      });
    } else {
      setIsFinished(true);
      void saveResults(allResults);
    }
  }, [isFinished, currentIndex, questions, startQuestionTimer, allResults, sessionDuration, config, saveResults, sessionId]);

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
  }, [answered, exitDialogOpen, handleNext, isFinished, isPaused, pauseQuestionTimer]);

  // Câu sai và câu trả lời theo từng câu (một từ có thể nằm ở nhiều câu)
  const { incorrectQuestions, userAnswers, matchingMistakes } = useMemo(
    () => summarizeIncorrect(questions, allResults),
    [questions, allResults],
  );

  // Thoát: Lưu và học tiếp sau (nút chính)
  const handleSaveAndExit = () => {
    setExitDialogOpen(false);
    // Nếu đã trả lời và đang ở câu cuối -> kết thúc phiên như bấm Tiếp (lưu Dexie, hiện kết quả), không lưu nháp
    if (answered && currentIndex + 1 >= questions.length) {
      handleNext();
      return;
    }

    const resumeIndex = answered ? currentIndex + 1 : currentIndex;
    savePracticeDraft({
      version: PRACTICE_DRAFT_VERSION,
          sessionId,
      questions,
      currentIndex: resumeIndex,
      results: allResults,
      elapsedSec: sessionDuration,
      savedAt: Date.now(),
      config,
    });
    router.push(exitHref);
  };

  // Thoát: Bỏ phiên (xóa nháp)
  const handleDiscardAndExit = () => {
    clearPracticeDraft();
    setExitDialogOpen(false);
    router.push(exitHref);
  };

  // Hủy thoát: Tiếp tục làm
  const handleCancelExit = () => {
    setExitDialogOpen(false);
    if (!answered && !isPaused) {
      resumeQuestionTimer();
    }
  };

  const isMultiBlank = Boolean(currentQuestion?.blanks && currentQuestion.blanks.length > 1);
  const activeSlot = multiState.questionId === currentQuestion?.id ? multiState.activeSlot : 0;
  const multiSelected = useMemo(
    () => (multiState.questionId === currentQuestion?.id ? multiState.selected : {}),
    [multiState.questionId, multiState.selected, currentQuestion?.id],
  );

  const handleSelectSlot = useCallback(
    (index: number) => {
      const qId = currentQuestion?.id;
      if (!qId) return;
      setMultiState((prev) => ({
        questionId: qId,
        activeSlot: index,
        selected: prev.questionId === qId ? prev.selected : {},
      }));
    },
    [currentQuestion?.id],
  );

  const handleMultiChoose = useCallback(
    (slotIndex: number, choice: string) => {
      const qId = currentQuestion?.id;
      const blanks = currentQuestion?.blanks;
      if (!qId || !blanks) return;
      setMultiState((prev) => {
        const baseSelected = prev.questionId === qId ? prev.selected : {};
        const nextSelected = { ...baseSelected, [slotIndex]: choice };
        let nextSlot = slotIndex;
        for (let offset = 1; offset <= blanks.length; offset++) {
          const candidate = (slotIndex + offset) % blanks.length;
          if (!nextSelected[candidate]) {
            nextSlot = candidate;
            break;
          }
        }
        return {
          questionId: qId,
          activeSlot: nextSlot,
          selected: nextSelected,
        };
      });
    },
    [currentQuestion?.id, currentQuestion?.blanks],
  );

  const multiBlank = useMemo(() => {
    const blanks = currentQuestion?.blanks;
    if (!isMultiBlank || !blanks) return undefined;
    const slotStates: Record<number, DialogueBlankState> = {};
    blanks.forEach((blank, i) => {
      const chosen = multiSelected[i];
      let status: DialogueBlankState['status'];
      if (!isCheckpoint && answered) {
        const accepted = [blank.answer, ...(blank.accept ?? [])];
        status = chosen !== undefined && accepted.includes(chosen) ? 'correct' : 'incorrect';
      } else if (i === activeSlot) {
        status = 'active';
      } else if (chosen) {
        status = 'filled';
      } else {
        status = 'empty';
      }
      slotStates[blank.index] = { text: chosen, status };
    });
    return {
      slotStates,
      onSelectSlot: answered
        ? undefined
        : (segIndex: number) => {
            const slotIdx = blanks.findIndex((b) => b.index === segIndex);
            if (slotIdx >= 0) handleSelectSlot(slotIdx);
          },
    };
  }, [isMultiBlank, currentQuestion?.blanks, multiSelected, isCheckpoint, answered, activeSlot, handleSelectSlot]);

  // Nếu phiên đã hoàn tất: hiển thị màn hình kết quả
  if (isFinished) {
    const displaySession: PracticeSession = savedSession ?? summarizeSession(config, allResults, sessionDuration);

    return (
      <SessionResult
        session={displaySession}
        incorrectQuestions={incorrectQuestions}
        saveError={saveError}
        onRetrySave={() => void saveResults(allResults)}
        mode={config.mode}
        config={config}
        nextReviewLine={nextReviewLine}
        userAnswers={userAnswers}
        matchingMistakes={matchingMistakes}
        completedQuestionIds={answeredQuestionIds(questions, allResults)}
      />
    );
  }

  if (!currentQuestion) {
    return null;
  }

  const renderQuestionComponent = () => {
    if (isMultiBlank) {
      return (
        <QuestionMultiFill
          key={currentQuestion.id}
          question={currentQuestion}
          answered={answered}
          onAnswer={handleAnswer}
          paused={isPaused || exitDialogOpen}
          activeSlot={activeSlot}
          selected={multiSelected}
          onSelectSlot={handleSelectSlot}
          onChoose={handleMultiChoose}
        />
      );
    }

    switch (currentQuestion.type) {
      case 'matching':
        return (
          <QuestionMatching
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
      case 'mc':
      default:
        return (
          <QuestionMc
            key={currentQuestion.id}
            question={currentQuestion}
            answered={answered}
            onAnswer={handleAnswer}
            paused={isPaused || exitDialogOpen}
          />
        );
    }
  };

  return (
    <SessionShell>
      {/* Thông báo tiếp cận cho Screen Reader */}
      <div role="status" className="sr-only">
        {`Câu ${currentIndex + 1} trên ${questions.length}`}
      </div>

      <SessionHeader
        regionLabel="Phiên luyện tập"
        exitLabel="Thoát phiên"
        onExit={() => {
          if (!answered && !isPaused) pauseQuestionTimer();
          setExitDialogOpen(true);
        }}
        index={currentIndex}
        total={questions.length}
        progress={(currentIndex + (answered ? 1 : 0)) / questions.length}
        duration={sessionDuration}
        isPaused={isPaused}
        pauseLabel={isPaused ? 'Tiếp tục làm bài' : 'Tạm dừng phiên'}
        pauseDisabled={answered || isFinished}
        onTogglePause={togglePause}
      />

      <KeyHints
        items={[
          ...(isMultiBlank || currentQuestion.type === 'mc'
            ? [{ keys: '1–4', label: 'Chọn đáp án' }]
            : currentQuestion.type === 'cloze' && currentQuestion.particleBank?.length
              ? [{ keys: `1–${Math.min(9, currentQuestion.particleBank.length)}`, label: 'Chọn trợ từ' }]
              : []),
          // Chế độ kiểm tra tự sang câu ngay sau khi trả lời nên không có bước bấm Enter để tiếp.
          ...(isCheckpoint ? [] : [{ keys: 'Enter', label: 'Tiếp' }]),
        ]}
      />

      <div className="relative flex min-h-0 flex-1 flex-col">
        {isPaused && !answered && (
          <PauseLayer title="Phiên đang tạm dừng" resumeLabel="Tiếp tục làm bài" onResume={togglePause} />
        )}

        {/* Chỉ vùng câu hỏi cuộn khi tràn; khối phản hồi luôn nằm dưới cùng */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden py-2 scroll-fade">
          {/* Tạm dừng: câu vẫn mounted để giữ chữ đang gõ; inert chặn focus và chạm xuyên lớp phủ */}
          <div
            key={currentQuestion.id}
            inert={isPaused}
            className="my-auto lg:my-0 lg:mt-[12vh] w-full space-y-6 py-2 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150"
          >
            <QuestionPrompt
              question={currentQuestion}
              filled={!isCheckpoint && answered ? filledAnswer(currentQuestion.answer) : undefined}
              multiBlank={multiBlank}
            />
            {renderQuestionComponent()}
          </div>
        </div>

        {!isCheckpoint && answered && lastResult && (
          <FeedbackPanel
            question={currentQuestion}
            result={lastResult}
            isLast={currentIndex + 1 >= questions.length}
            onNext={handleNext}
          />
        )}
      </div>

      {/* Hộp thoại xác nhận thoát với 3 lựa chọn */}
      <AlertDialog open={exitDialogOpen} onOpenChange={setExitDialogOpen}>
        <AlertDialogContent size="lg" initialFocus={keepGoingRef}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {isDue ? 'Tạm dừng hoặc thoát phiên ôn tập?' : 'Tạm dừng hoặc thoát phiên luyện tập?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Bạn có thể lưu lại tiến độ để học tiếp sau, hoặc bỏ phiên để xóa dữ liệu làm dở.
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

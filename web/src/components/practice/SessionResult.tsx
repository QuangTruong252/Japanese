'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowRight, Check, CheckCircle2, X } from 'lucide-react';
import { FeatureIcon } from '@/components/FeatureIcon';
import { MatchingMistakes } from '@/components/practice/MatchingFeedback';
import { Furigana } from '@/components/Furigana';
import { Accent, ListRow, SectionHeader, SoftScene, TornCard } from '@/components/PaperKit';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  clearNewSessionRequest,
  recordSeenLessonIds,
  savePracticeDraft,
  PRACTICE_DRAFT_VERSION,
} from '@/lib/practice-draft';
import { checkpointConfig, isCheckpointPassed, selectCheckpointQuestions, showsPace } from '@/lib/checkpoint';
import { AUDIO_IMPORT_ENABLED } from '@/lib/features';
import { WEEK0_HREF } from '@/lib/week0-storage';
import { CHECKPOINT_PART, lessonSetHref } from '@/lib/lesson-set-core';
import { practiceConfig, selectPracticeQuestions, type PracticePart } from '@/lib/lesson-set-practice';
import { loadLessons, loadVocabMap } from '@/lib/lessons';
import { containsJapanese } from '@/lib/japanese';
import { answerText, scoreUnit, userAnswerFor } from '@/lib/practice';
import type { MatchingMistake, PracticeConfig, PracticeSession, QuestionItem } from '@/types';

const RESULT_SCENE = {
  src: '/assets/illustrations/scenes/eating-together-v1.webp',
  width: 1200,
  height: 600,
  alt: { vi: '' },
};

export function SessionResult({
  session,
  incorrectQuestions,
  saveError,
  onRetrySave,
  mode = 'lesson',
  nextReviewLine,
  userAnswers = {},
  matchingMistakes = {},
  config,
  hasMoreDue = false,
  onContinueReview,
  isPlanLoading = false,
  blockedReason,
  completedQuestionIds,
  roadmap,
  notice,
}: {
  session: PracticeSession;
  incorrectQuestions: QuestionItem[];
  saveError?: string | null;
  onRetrySave?: () => void;
  mode?: PracticeConfig['mode'];
  nextReviewLine?: string | null;
  userAnswers?: Record<string, string>;
  matchingMistakes?: Record<string, MatchingMistake[]>;
  config?: PracticeConfig;
  hasMoreDue?: boolean;
  onContinueReview?: () => void;
  isPlanLoading?: boolean;
  blockedReason?: string | null;
  completedQuestionIds?: string[];
  /**
   * Kết quả của một việc Lộ trình: trạng thái là của việc đó, không phải của lô ôn tự do, và không có
   * lối ghi nháp tự do (nó sẽ đè phiên tự do người học đang giữ).
   */
  roadmap?: { committed: boolean; remaining: number };
  /** Dải thông báo ở đầu nội dung; phải nằm trong lớp phủ toàn màn thì mới không bị che. */
  notice?: ReactNode;
}) {
  const router = useRouter();
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const isDue = mode === 'due';
  const isCheckpoint = config?.lessonSet?.part === CHECKPOINT_PART;
  const lessonSetPart = config?.lessonSet?.part;
  const roundPart: PracticePart | null =
    lessonSetPart === 'vocab' || lessonSetPart === 'particles' || lessonSetPart === 'conjugation' || lessonSetPart === 'grammar'
      ? lessonSetPart
      : null;
  const passed = isCheckpoint
    ? isCheckpointPassed({ correct: session.correctCount, total: session.totalQuestions })
    : false;

  // Gom toàn bộ danh sách bài học từ config hoặc session
  const lessons = useMemo(() => {
    const list = config?.lessons ?? session.selectedLessons ?? [];
    return [...new Set(list)].sort((a, b) => a - b);
  }, [config?.lessons, session.selectedLessons]);

  const lessonsParam = lessons.length > 0 ? lessons.join(',') : '';
  // Phiên của Bài tập bài N quay về màn đó thay vì màn cấu hình luyện tập chung.
  const practiceHref = config?.lessonSet
    ? lessonSetHref(config.lessonSet.lesson)
    : lessonsParam ? `/luyen-tap/bai-tap?lessons=${lessonsParam}` : '/luyen-tap/bai-tap';
  const lessonsLabel = lessons.length > 0 ? `Bài ${lessons.join(', ')}` : 'Luyện tập';
  const primaryLesson = lessons[0];
  const lessonHref = primaryLesson ? `/hoc/${primaryLesson}` : '/hoc';

  useEffect(() => {
    router.prefetch(practiceHref);
    router.prefetch('/on-tap');
    router.prefetch('/');
    if (primaryLesson) {
      router.prefetch(lessonHref);
    }
  }, [router, lessonHref, primaryLesson, practiceHref]);

  const handleRetryIncorrect = () => {
    if (incorrectQuestions.length === 0 || roadmap || loadingMore) return;
    setMoreError('');

    const saved = savePracticeDraft({
      version: PRACTICE_DRAFT_VERSION,
      questions: incorrectQuestions,
      currentIndex: 0,
      results: [],
      elapsedSec: 0,
      savedAt: Date.now(),
      config: {
        mode: 'lesson',
        ...(config?.source === 'weak-points' ? { source: 'weak-points' as const } : {}),
        lessons: [...new Set(incorrectQuestions.map((q) => q.lesson))].sort((a, b) => a - b),
        maxLearnedLesson: Math.max(0, ...incorrectQuestions.map((q) => q.lesson)),
        selectedTypes: [...new Set(incorrectQuestions.map((q) => q.type))],
        questionCount: incorrectQuestions.length,
      },
    });
    // Nháp chưa ghi được mà vẫn chuyển trang thì màn phiên sẽ mở nháp cũ hoặc trống.
    if (!saved) {
      setMoreError('Không mở được lượt làm lại. Hãy thử lại.');
      return;
    }
    clearNewSessionRequest();

    const href = `/luyen-tap/phien?resume=${Date.now()}`;
    router.push(href);
  };

  const handlePracticeMore = async () => {
    if (loadingMore || !config?.lessonSet) return;
    if (!roundPart && !(isCheckpoint && !passed)) return;
    setLoadingMore(true);
    setMoreError('');
    try {
      const targetLesson = config.lessonSet.lesson;
      const [lessonData, vocabMap, { generateQuestions }] = await Promise.all([loadLessons([targetLesson]), loadVocabMap([targetLesson]), import('@/lib/questions')]);
      const pool = generateQuestions(lessonData, vocabMap);
      // partPoolSizes cần kho nghe/đọc/dịch; chỉ nạp khi người học bấm luyện thêm.
      const { partPoolSizes } = await import('@/lib/lesson-set');
      let nextQuestions: QuestionItem[];
      let nextConfig: PracticeConfig;
      if (roundPart) {
        const poolSize = partPoolSizes(targetLesson, pool)[roundPart];
        const seen = recordSeenLessonIds(targetLesson, roundPart, completedQuestionIds ?? [], poolSize);
        nextQuestions = selectPracticeQuestions(pool, targetLesson, roundPart, Math.random, seen);
        nextConfig = practiceConfig(targetLesson, roundPart);
      } else {
        nextQuestions = selectCheckpointQuestions(pool, targetLesson);
        nextConfig = checkpointConfig(targetLesson);
      }
      if (nextQuestions.length === 0) throw new Error('empty');
      const saved = savePracticeDraft({
        version: PRACTICE_DRAFT_VERSION,
        sessionId: crypto.randomUUID(),
        questions: nextQuestions,
        currentIndex: 0,
        results: [],
        elapsedSec: 0,
        savedAt: Date.now(),
        config: nextConfig,
      });
      if (!saved) throw new Error('draft');
      clearNewSessionRequest();
      router.push(`/luyen-tap/phien?resume=${Date.now()}`);
    } catch {
      setMoreError('Không mở được lượt mới. Hãy thử lại.');
      setLoadingMore(false);
    }
  };

  // Câu ghép cặp chấm từng cặp nên số mục được chấm có thể nhiều hơn số câu.
  const questionCount = completedQuestionIds?.length ?? session.totalQuestions;
  const unit = scoreUnit(session.totalQuestions, questionCount);
  const checkpointFailed = isCheckpoint && !passed;
  const opensNewRound = Boolean(roundPart) || checkpointFailed;
  const retryFirst = !isDue && !roadmap && incorrectQuestions.length > 0;
  // Hai đường này là việc bắt buộc tiếp theo nên không nhường nút đỏ cho làm lại câu sai.
  const keepsPrimary = checkpointFailed || config?.source === 'tuan-0';
  const demoted = retryFirst && !keepsPrimary;
  const retryLabel = `Làm lại ${incorrectQuestions.length} câu sai`;
  const primaryLabel = loadingMore
    ? 'Đang mở…'
    : roundPart
      ? `Luyện thêm ${config?.questionCount ?? questionCount} câu mới`
      : checkpointFailed
        ? 'Làm lại kiểm tra chốt bài'
        : config?.source === 'tuan-0'
          ? 'Về kiểm tra bài 1–14'
          : config?.lessonSet ? `Về Bài tập bài ${config.lessonSet.lesson}` : 'Luyện tiếp';

  const minutes = Math.max(1, Math.round(session.durationSeconds / 60));
  // Tốc độ chỉ có nghĩa với phiên chốt bài và bài tập tổng hợp; các phần của Bài tập bài N có độ dài khác nhau.
  const paced = showsPace(config, isDue) && session.totalQuestions > 0 && session.durationSeconds > 0;
  const durationText = `${minutes} phút` + (paced ? ` · ${Math.round(session.durationSeconds / questionCount)} giây/câu` : '');

  return (
    // Phủ toàn màn như SessionShell: khung phiên đã ẩn menu, nên kết quả không được chừa lề cho sidebar của layout.
    <main className="fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-background pb-[env(safe-area-inset-bottom,0px)]">
    <div className="mx-auto w-full max-w-2xl px-4 md:max-w-[760px] pb-12 pt-3 sm:px-6">
      {notice}
      {/* Thông báo tiếp cận cho Screen Reader */}
      <div role="status" className="sr-only">
        {isDue
          ? `Đã hoàn thành phiên ôn tập. Đã ôn ${session.totalQuestions} mục, ${session.correctCount} ${unit} đúng.`
          : `Đã hoàn thành phiên luyện tập. ${session.correctCount} trên ${session.totalQuestions} ${unit} đúng.`}
      </div>

      <SoftScene
        asset={RESULT_SCENE}
        sizes="(min-width: 672px) 672px, 100vw"
        eager
        imageClassName="h-40 object-center"
        className="-mx-4 w-[calc(100%+2rem)] sm:mx-0 sm:w-full"
      />

      {/* Thẻ giấy lấn lên mép dưới tranh: số liệu và nút son duy nhất */}
      <div className="relative -mt-8">
        <Accent kind="sprig-right" className="-right-10 -top-14 w-28" />
        <TornCard>
          <p className="font-serif text-sm font-bold tracking-wide text-primary">/ Kết quả /</p>
          {isDue ? (
            <>
              <h1 className="mt-2 font-serif text-2xl font-semibold text-foreground sm:text-3xl">
                Đã ôn <span className="text-5xl font-bold text-primary">{session.totalQuestions}</span> mục
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {nextReviewLine ? `Lần ôn kế tiếp: ${nextReviewLine}` : `${durationText} · Ôn tập`}
              </p>
            </>
          ) : (
            <>
              <h1 className="mt-2 font-serif text-2xl font-semibold text-foreground sm:text-3xl">
                <span className="text-5xl font-bold text-primary">{session.correctCount}</span>
                <span className="text-4xl font-bold">/{session.totalQuestions}</span> {unit} đúng
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {unit === 'mục' && `${questionCount} câu · `}{durationText} · {lessonsLabel}
              </p>
              {isCheckpoint && (
                <p
                  className={`mt-2 flex items-center gap-1.5 text-sm font-medium ${
                    passed ? 'text-success' : 'text-destructive'
                  }`}
                >
                  {passed ? (
                    <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{passed ? 'Đạt kiểm tra chốt bài' : 'Chưa đạt (cần từ 80%)'}</span>
                </p>
              )}
            </>
          )}

          {/* Nút son duy nhất */}
          <div className="mt-5">
            {isDue ? (
              isPlanLoading ? (
                <Button size="quiz" className="w-full font-semibold" disabled>
                  Đang lưu và tính toán...
                </Button>
              ) : hasMoreDue ? (
                <Button
                  size="quiz"
                  className="w-full font-semibold"
                  onClick={onContinueReview ?? (() => router.push('/on-tap'))}
                >
                  Ôn tiếp
                  <ArrowRight aria-hidden="true" />
                </Button>
              ) : blockedReason === 'no-audio' && AUDIO_IMPORT_ENABLED ? (
                <Button
                  size="quiz"
                  className="w-full font-semibold"
                  onClick={() => router.push('/cai-dat/audio')}
                >
                  Cài đặt âm thanh
                  <ArrowRight aria-hidden="true" />
                </Button>
              ) : (
                <Button size="quiz" className="w-full font-semibold" onClick={() => router.push('/')}>
                  Về Hôm nay
                  <ArrowRight aria-hidden="true" />
                </Button>
              )
            ) : (
              <div className="flex flex-col gap-2">
                {moreError && <p role="alert" className="text-sm text-destructive">✕ {moreError}</p>}
                {retryFirst && !keepsPrimary && (
                  <Button size="quiz" className="w-full font-semibold" disabled={loadingMore} onClick={handleRetryIncorrect}>
                    {retryLabel}
                    <ArrowRight aria-hidden="true" />
                  </Button>
                )}
                <Button
                  size="quiz"
                  variant={demoted ? 'outline' : 'default'}
                  className="w-full font-semibold"
                  disabled={loadingMore}
                  onClick={
                    opensNewRound
                      ? () => void handlePracticeMore()
                      : () => router.push(config?.source === 'tuan-0' ? WEEK0_HREF : practiceHref)
                  }
                >
                  {primaryLabel}
                  {!demoted && <ArrowRight aria-hidden="true" />}
                </Button>
                {retryFirst && keepsPrimary && (
                  <Button size="quiz" variant="outline" className="w-full font-semibold" disabled={loadingMore} onClick={handleRetryIncorrect}>
                    {retryLabel}
                  </Button>
                )}
                {opensNewRound && (
                  <Link href={practiceHref} className={buttonVariants({ size: 'quiz', variant: retryFirst ? 'ghost' : 'outline' })}>
                    {`Về Bài tập bài ${config!.lessonSet!.lesson}`}
                  </Link>
                )}
              </div>
            )}
          </div>
        </TornCard>
      </div>

      <div className="mt-6 space-y-6">
        {/* Lỗi lưu bộ nhớ máy nếu có */}
        {saveError && (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-xl border border-destructive/50 bg-destructive/10 p-4 text-destructive"
          >
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle className="size-5 shrink-0" aria-hidden="true" />
              <span>Lỗi lưu kết quả vào bộ nhớ máy</span>
            </div>
            <p className="text-sm">{saveError}</p>
            {onRetrySave && (
              <div className="pt-1">
                <Button
                  size="quiz"
                  variant="outline"
                  className="w-full text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={onRetrySave}
                >
                  Thử lại
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Thông báo trạng thái lô ôn tập khi không còn mục tiếp tục */}
        {roadmap && roadmap.committed && (
          <div className="flex items-center gap-2.5 rounded-xl border border-success/30 bg-success/10 p-4 text-sm font-medium text-success">
            <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" />
            <span>
              {roadmap.remaining > 0
                ? `Đã ghi vào Lộ trình. Còn ${roadmap.remaining} mục của việc này chưa ôn.`
                : 'Đã ghi vào Lộ trình. Việc này đã xong.'}
            </span>
          </div>
        )}
        {!roadmap && isDue && !isPlanLoading && !hasMoreDue && (
          <>
            {blockedReason === 'no-audio' ? (
              <div className="space-y-1 rounded-xl border border-warning/40 bg-warning/10 p-4 text-warning">
                <p className="text-sm font-semibold">
                  Các mục đến hạn còn lại chỉ có câu dạng nghe, nhưng thiết bị chưa có giọng tiếng Nhật (ja-JP).
                </p>
                <p className="text-xs text-muted-foreground">
                  Hạn ôn của các mục này được giữ nguyên. Bạn có thể cài đặt giọng đọc để tiếp tục.
                </p>
              </div>
            ) : blockedReason === 'no-questions' ? (
              <div className="space-y-1 rounded-xl border border-border bg-card p-4">
                <p className="text-sm font-semibold text-foreground">
                  Không thể tạo câu hỏi cho các mục còn lại. Hạn ôn được giữ nguyên.
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 rounded-xl border border-success/30 bg-success/10 p-4 text-sm font-medium text-success">
                <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" />
                <span>Đã xong các mục đến hạn lúc này</span>
              </div>
            )}
          </>
        )}

        {/* Danh sách câu cần xem lại hoặc trạng thái hoàn hảo */}
        {incorrectQuestions.length === 0 ? (
          <div className="flex items-center gap-2.5 text-sm font-medium text-success">
            <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" />
            <span>Đúng tất cả {session.totalQuestions} {unit}</span>
          </div>
        ) : (
          <section aria-labelledby="result-review-heading">
            <SectionHeader id="result-review-heading" title={`Câu cần xem lại (${incorrectQuestions.length})`} />
            <ol className="divide-y divide-border border-y border-border">
              {incorrectQuestions.map((q, i) => {
                const correctText = answerText(q.answer);
                const userAnswer = userAnswerFor(userAnswers, q);

                return (
                  <li key={q.id} className="flex items-start gap-3 py-4">
                    <span
                      className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-primary"
                      aria-hidden="true"
                    >
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1 space-y-2">
                      {containsJapanese(q.prompt) ? (
                        <Furigana text={q.prompt} className="jp-display max-w-full text-lg font-bold text-foreground" />
                      ) : (
                        <p className="text-base font-medium text-foreground">{q.prompt}</p>
                      )}

                      {q.type === 'matching' && q.pairs ? (
                        <MatchingMistakes pairs={q.pairs} userAnswer={userAnswer} mistakes={matchingMistakes[q.id]} />
                      ) : (
                        <>
                          {/* Câu trả lời của người học bị gạch ngang kèm icon X */}
                          <div className="flex flex-wrap items-center gap-x-2 text-sm text-destructive">
                            <X className="size-4 shrink-0" aria-hidden="true" />
                            <span className="text-xs text-muted-foreground">Bạn trả lời:</span>
                            {userAnswer && userAnswer.trim().length > 0 ? (
                              <Furigana text={userAnswer} zoomable={false} className="jp font-medium line-through" />
                            ) : (
                              <span className="italic text-muted-foreground">Chưa biết</span>
                            )}
                          </div>

                          {/* Đáp án đúng kèm icon Check */}
                          <div className="flex flex-wrap items-center gap-x-2 text-sm text-success">
                            <Check className="size-4 shrink-0" aria-hidden="true" />
                            <span className="text-xs text-muted-foreground">Đáp án đúng:</span>
                            <span className="jp font-medium">
                              <Furigana text={correctText} zoomable={false} />
                            </span>
                          </div>
                        </>
                      )}

                      {q.explanationVi && q.explanationVi.trim() !== q.prompt.trim() && <p className="text-sm text-muted-foreground">{q.explanationVi}</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {/* Các dòng điều hướng */}
        <div className="space-y-2">
          {config?.source === 'weak-points' && <ListRow href="/on-tap/diem-yeu" icon={<FeatureIcon name="weak-points" />} title="Về Điểm yếu" />}
          {isDue && moreError && <p role="alert" className="text-sm text-destructive">✕ {moreError}</p>}
          {isDue && incorrectQuestions.length > 0 && !roadmap && (
            <ListRow
              icon={<FeatureIcon name="practice" />}
              title="Làm lại câu sai"
              detail={`Luyện lại ${incorrectQuestions.length} câu chưa đúng`}
              onClick={handleRetryIncorrect}
            />
          )}
          {isDue ? (
            <>
              <ListRow
                href="/on-tap/diem-yeu"
                icon={<FeatureIcon name="weak-points" />}
                title="Xem điểm yếu của tôi"
              />
              <ListRow href="/on-tap" icon={<FeatureIcon name="review" />} title="Về trang ôn tập" />
            </>
          ) : (
            lessons.length === 1 && (
              <ListRow href={lessonHref} icon={<FeatureIcon name="lesson" />} title={`Về Bài ${lessons[0]}`} />
            )
          )}
          <ListRow href="/" icon={<FeatureIcon name="home" />} title="Về Hôm nay" />
        </div>
      </div>
    </div>
    </main>
  );
}

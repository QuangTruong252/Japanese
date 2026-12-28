'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ChevronLeft, ChevronRight, Undo2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { LazyMotion, MotionConfig, animate, domMax, useMotionValue, useTransform, type PanInfo } from 'framer-motion';
import { KeyHints } from '@/components/practice/SessionFrame';
import { RoadmapReturn } from '@/components/roadmap/bridge/RoadmapGate';
import { Button, buttonVariants } from '@/components/ui/button';
import { StepProgress } from '@/components/ui/progress';
import { db } from '@/lib/db';
import { applyReview, Rating, type Grade } from '@/lib/fsrs';
import type { HanvietGuess } from '@/lib/hanviet-guess';
import { getVocabLearningTime, getVocabTargetId, saveVocabRecall, undoVocabRecall, type VocabRecallRecord } from '@/lib/vocab-learning';
import { isNewWord, orderForPicking } from '@/lib/vocab-pick';
import { type RatingCounts, parseVocabDraft, readVocabDraftRaw, subscribeVocabDraft, writeVocabDraft } from '@/lib/vocab-draft';
import { cardKeyAction } from '@/lib/session-keys';
import type { Admission, RoadmapBridge } from '@/lib/roadmap-bridge';
import type { Work } from '@/lib/roadmap-contract';
import { DEFAULT_SETTINGS, getSettingsSnapshot, saveSettings, subscribeSettings } from '@/lib/settings';
import { cn } from '@/lib/utils';
import type { ExampleSentence, VocabWord } from '@/types';
import { VocabCard } from './VocabCard';
import { VocabComplete } from './VocabComplete';
import { VocabRatingButtons, VocabRatingHelp } from './VocabRatingButtons';
import { VocabSelectStep } from './VocabSelectStep';
import { RATING_OPTIONS, findExampleForWord, formatInterval, ratingKey, type VocabEntry } from './vocab-shared';

export interface VocabLearningFlowProps {
  lessonNumber: number;
  lessonTitle: string;
  words: VocabWord[];
  examples: ExampleSentence[];
  /** Gợi ý đoán nghĩa và cảnh báo hiểu nhầm theo Hán Việt, khóa là id từ. */
  guesses: Record<string, HanvietGuess>;
  /** Việc Lộ trình: chỉ học đúng các từ còn lại, mỗi lần chấm ghi nguyên tử cùng bằng chứng. */
  roadmap?: { admission: Admission; bridge: RoadmapBridge };
  /** Chọn sẵn các từ này ở bước chọn (việc ôn từ của Tuần 0); người học vẫn đổi được. */
  initialPicked?: readonly string[];
}

// Vuốt thẻ đã lật: phải = Nhớ được, trái = Quên mất. Là lối tắt, bốn nút vẫn giữ nguyên.
const SWIPE_DISTANCE = 100;
const SWIPE_VELOCITY = 500;

const EMPTY_RATING_COUNTS: RatingCounts = { again: 0, hard: 0, good: 0, easy: 0 };
const QUICK_PICK_SIZES = [5, 10] as const;
const DEFAULT_PICK_SIZE = 10;

interface LastRecall {
  /** Null khi lần chấm này được phát lại từ bằng chứng đã có: thẻ trước đó không còn để hoàn tác. */
  record: VocabRecallRecord | null;
  evidenceId?: string;
  index: number;
  grade: Grade;
}

export function VocabLearningFlow({
  lessonNumber,
  lessonTitle,
  words,
  examples,
  guesses,
  roadmap,
  initialPicked,
}: VocabLearningFlowProps) {
  const router = useRouter();
  const workRef = useRef<Work | undefined>(roadmap?.admission.work);
  const [roadmapLeft, setRoadmapLeft] = useState(0);
  const prefix = `vocab-${String(lessonNumber).padStart(2, '0')}-`;
  const storedReviewItems = useLiveQuery(
    () => db.reviewItems.where('targetId').startsWith(prefix).toArray(),
    [prefix],
  );
  const entries = useMemo<VocabEntry[]>(
    () => words.map((word, index) => ({
      word,
      targetId: getVocabTargetId(lessonNumber, index),
      example: word.example ?? findExampleForWord(word, examples),
    })),
    [examples, lessonNumber, words],
  );
  const reviewByTargetId = useMemo(
    () => new Map((storedReviewItems ?? []).map((item) => [item.targetId, item])),
    [storedReviewItems],
  );
  const entriesWithProgress = useMemo(
    () => orderForPicking(entries.map((entry) => ({ ...entry, reviewItem: reviewByTargetId.get(entry.targetId) }))),
    [entries, reviewByTargetId],
  );
  const availableEntries = useMemo(
    () => entriesWithProgress.filter(({ word }) => Boolean(word.meaning.vi.trim())),
    [entriesWithProgress],
  );
  // null = chưa tự chọn: mặc định một lượt ngắn, ưu tiên từ chưa vào lịch ôn.
  const [pickedIds, setPickedIds] = useState<Set<string> | null>(() => (initialPicked?.length ? new Set(initialPicked) : null));
  const pickFirst = (size: number) => new Set(availableEntries.slice(0, size).map(({ targetId }) => targetId));
  const selectedIds = pickedIds ?? pickFirst(DEFAULT_PICK_SIZE);
  const [stage, setStage] = useState<'select' | 'study' | 'complete'>(roadmap ? 'study' : 'select');
  // Việc Lộ trình học thẳng các từ còn lại theo index gốc, không qua bước chọn từ.
  const [sessionWords, setSessionWords] = useState<VocabEntry[]>(() => {
    if (!roadmap) return [];
    const owed = new Set(roadmap.admission.launch.targetIds);
    return entries.filter(({ targetId, word }) => owed.has(targetId) && Boolean(word.meaning.vi.trim()));
  });
  const [currentIndex, setCurrentIndex] = useState(0);
  // true = đang xem mặt sau (đáp án); chạm thẻ lật qua lại, chấm điểm chỉ ở mặt sau.
  const [revealed, setRevealed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveConflict, setSaveConflict] = useState(false);
  const [ratingCounts, setRatingCounts] = useState<RatingCounts>(() => {
    const saved = (roadmap?.admission.draft?.payload as { counts?: RatingCounts } | null)?.counts;
    return saved && typeof saved.again === 'number' ? saved : EMPTY_RATING_COUNTS;
  });
  const [lastRecall, setLastRecall] = useState<LastRecall | null>(null);
  const [undoError, setUndoError] = useState<string | null>(null);
  const draftRaw = useSyncExternalStore(
    subscribeVocabDraft,
    () => readVocabDraftRaw(lessonNumber),
    () => null,
  );
  const draft = useMemo(
    () => parseVocabDraft(draftRaw, new Set(availableEntries.map(({ targetId }) => targetId))),
    [availableEntries, draftRaw],
  );
  const cardStartedAt = useRef(0);
  useEffect(() => {
    if (roadmap) cardStartedAt.current = getVocabLearningTime();
  }, [roadmap]);

  // Nháp theo từ còn lại: Lộ trình giữ riêng theo resumeKey, phiên tự do giữ nháp theo bài.
  const persistDraft = (from: number | null, counts: RatingCounts) => {
    if (!roadmap) return;
    if (from === null) roadmap.bridge.discardDraft(roadmap.admission.enrollment.id, roadmap.admission.launch.resumeKey);
    else {
      roadmap.bridge.saveDraft(roadmap.admission, {
        targetIds: sessionWords.slice(from).map(({ targetId }) => targetId),
        position: 0, answers: [], payload: { counts },
      });
    }
  };
  const afterRoadmapWrite = (work: Work) => {
    workRef.current = work;
    const covered = new Set([...work.completedIds, ...work.exemptIds]);
    setRoadmapLeft(work.targetIds.filter((id) => !covered.has(id)).length);
  };
  const dragX = useMotionValue(0);
  const dragRotate = useTransform(dragX, [-240, 240], [-6, 6]);
  const studyContentRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (stage === 'study') studyContentRef.current?.focus();
  }, [currentIndex, revealed, stage]);

  const selectedCount = availableEntries.filter(({ targetId }) => selectedIds.has(targetId)).length;
  const activeWord = sessionWords[currentIndex];
  const activeReviewItem = activeWord ? reviewByTargetId.get(activeWord.targetId) : undefined;
  const activeGuess = activeWord && guesses[activeWord.word.id];
  // Việc Lộ trình vào thẳng thẻ khi lịch ôn còn đang tải: lúc đó không thấy mục ôn chưa có nghĩa là từ mới.
  const canGuess = storedReviewItems !== undefined && isNewWord(activeReviewItem);
  const ratingIntervals = useMemo(() => {
    const intervals = new Map<Grade, string>();
    if (!activeWord || !revealed) return intervals;
    const now = new Date();
    for (const { grade } of RATING_OPTIONS) {
      intervals.set(grade, formatInterval(applyReview(activeReviewItem?.fsrsCard, grade, now).dueAt, now));
    }
    return intervals;
  }, [activeReviewItem?.fsrsCard, activeWord, revealed]);

  const presets = [
    ...QUICK_PICK_SIZES.filter((size) => size < availableEntries.length).map((size) => ({
      label: `${size} từ`,
      ids: pickFirst(size),
    })),
    { label: 'Tất cả', ids: new Set(availableEntries.map(({ targetId }) => targetId)) },
    { label: 'Bỏ chọn', ids: new Set<string>() },
  ];

  const toggleWord = (targetId: string) => {
    const next = new Set(selectedIds);
    if (next.has(targetId)) next.delete(targetId);
    else next.add(targetId);
    setPickedIds(next);
  };

  const beginStudy = (chosen: VocabEntry[], startIndex: number, counts: RatingCounts = EMPTY_RATING_COUNTS) => {
    setSessionWords(chosen.map(({ targetId, word, example }) => ({ targetId, word, example })));
    setCurrentIndex(startIndex);
    setRevealed(false);
    setRatingCounts({ ...counts });
    setSaveError(null);
    setLastRecall(null);
    setUndoError(null);
    cardStartedAt.current = getVocabLearningTime();
    writeVocabDraft(lessonNumber, { targetIds: chosen.map(({ targetId }) => targetId), currentIndex: startIndex, counts });
    setStage('study');
  };

  const startSession = () => {
    const chosen = availableEntries.filter(({ targetId }) => selectedIds.has(targetId));
    if (chosen.length === 0 || storedReviewItems === undefined) return;
    beginStudy(chosen, 0);
  };

  const resumeDraft = () => {
    if (!draft || storedReviewItems === undefined) return;
    const byId = new Map(availableEntries.map((entry) => [entry.targetId, entry]));
    beginStudy(draft.targetIds.map((id) => byId.get(id)!), draft.currentIndex, draft.counts);
  };

  // Lối "Tiếp tục" từ Bảng tin (?tiep-tuc=1) vào thẳng thẻ đang dở, không dừng ở màn chọn từ.
  // Đọc URL ở client thay vì useSearchParams để trang vẫn prerender tĩnh.
  const autoResumeDone = useRef(false);
  useEffect(() => {
    if (autoResumeDone.current || stage !== 'select' || !draft || storedReviewItems === undefined) return;
    if (new URLSearchParams(window.location.search).get('tiep-tuc') !== '1') return;
    autoResumeDone.current = true;
    window.history.replaceState(null, '', window.location.pathname);
    // Đồng bộ một lần với URL sau khi Dexie tải xong (ref chặn lặp): chỉ thêm đúng một lần render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    resumeDraft();
  });

  const undoLastRecall = async () => {
    if (!lastRecall?.record || saving) return;
    setSaving(true);
    setUndoError(null);
    setSaveConflict(false);
    try {
      if (roadmap && workRef.current && lastRecall.evidenceId) {
        const undone = await roadmap.bridge.undoVocab(roadmap.admission, workRef.current, {
          record: lastRecall.record, evidenceId: lastRecall.evidenceId,
        });
        if (!undone.ok) {
          if (undone.detail === 'elsewhere') setSaveConflict(true);
          setUndoError(undone.detail === 'stale'
            ? 'Không hoàn tác được vì từ này vừa được cập nhật ở lượt khác.'
            : undone.detail === 'elsewhere'
              ? 'Việc này vừa thay đổi ở nơi khác. Hãy tải lại trang để xem tiến độ mới.'
              : 'Chưa hoàn tác được. Hãy thử lại.');
          if (undone.detail === 'stale') setLastRecall(null);
          return;
        }
        afterRoadmapWrite(undone.value);
      } else if (!(await undoVocabRecall(lastRecall.record))) {
        setUndoError('Không hoàn tác được vì từ này vừa được cập nhật ở lượt khác.');
        setLastRecall(null);
        return;
      }
      const key = ratingKey(lastRecall.grade);
      const counts = { ...ratingCounts, [key]: Math.max(0, ratingCounts[key] - 1) };
      setRatingCounts(counts);
      setCurrentIndex(lastRecall.index);
      setRevealed(true);
      setStage('study');
      if (roadmap) persistDraft(lastRecall.index, counts);
      else {
        writeVocabDraft(lessonNumber, {
          targetIds: sessionWords.map(({ targetId }) => targetId),
          currentIndex: lastRecall.index,
          counts,
        });
      }
      cardStartedAt.current = getVocabLearningTime();
      setLastRecall(null);
    } catch {
      setUndoError('Chưa hoàn tác được. Hãy thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const rateCurrentWord = async (grade: Grade): Promise<boolean> => {
    if (!activeWord || saving) return false;
    setSaving(true);
    setSaveError(null);
    setSaveConflict(false);
    try {
      const elapsedMs = getVocabLearningTime() - cardStartedAt.current;
      let record: VocabRecallRecord | null;
      let evidenceId: string | undefined;
      if (roadmap && workRef.current) {
        const saved = await roadmap.bridge.rateVocab(roadmap.admission, workRef.current, {
          targetId: activeWord.targetId, grade, elapsedMs,
        });
        if (!saved.ok) {
          setSaveConflict(saved.code === 'conflict');
          setSaveError(saved.code === 'conflict'
            ? 'Việc này vừa thay đổi ở nơi khác. Hãy tải lại trang để xem tiến độ mới.'
            : 'Chưa lưu được kết quả vào máy. Hãy thử lại; thẻ này chưa được ghi nhận.');
          return false;
        }
        ({ record, evidenceId } = saved.value);
        afterRoadmapWrite(saved.value.work);
      } else {
        record = await saveVocabRecall({ targetId: activeWord.targetId, lesson: lessonNumber, grade, elapsedMs });
      }
      setLastRecall({ record, evidenceId, index: currentIndex, grade });
      setUndoError(null);
      const counts = { ...ratingCounts, [ratingKey(grade)]: ratingCounts[ratingKey(grade)] + 1 };
      setRatingCounts(counts);
      if (currentIndex + 1 >= sessionWords.length) {
        if (roadmap) persistDraft(null, counts);
        else writeVocabDraft(lessonNumber, null);
        setStage('complete');
      } else {
        if (roadmap) persistDraft(currentIndex + 1, counts);
        else {
          writeVocabDraft(lessonNumber, {
            targetIds: sessionWords.map(({ targetId }) => targetId),
            currentIndex: currentIndex + 1,
            counts,
          });
        }
        setCurrentIndex((index) => index + 1);
        setRevealed(false);
        cardStartedAt.current = getVocabLearningTime();
      }
      return true;
    } catch {
      setSaveError('Chưa lưu được kết quả vào máy. Hãy thử lại; thẻ này chưa được ghi nhận.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSwipeEnd = async (_: unknown, info: PanInfo) => {
    const dir = info.offset.x > SWIPE_DISTANCE || info.velocity.x > SWIPE_VELOCITY ? 1
      : info.offset.x < -SWIPE_DISTANCE || info.velocity.x < -SWIPE_VELOCITY ? -1 : 0;
    if (dir === 0 || saving) return; // dragSnapToOrigin đưa thẻ về chỗ
    await animate(dragX, dir * window.innerWidth, { duration: 0.2, ease: [0.22, 1, 0.36, 1] });
    if (!(await rateCurrentWord(dir > 0 ? Rating.Good : Rating.Again))) dragX.set(0); // lưu lỗi: thẻ cũ quay lại
  };

  // Thẻ mới về giữa trước khi vẽ, để thẻ cũ không nháy lại giữa màn hình.
  useLayoutEffect(() => {
    dragX.set(0);
  }, [currentIndex, dragX]);

  // Phím tắt học thẻ: trình xử lý đọc state mới nhất qua ref, nên listener chỉ gắn một lần theo stage.
  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keyHandlerRef.current = (e) => {
      if (stage !== 'study' || !activeWord) return;
      const dialogOpen = Boolean(document.querySelector('[role="dialog"],[role="alertdialog"]'));
      const action = cardKeyAction(e, revealed, dialogOpen);
      if (!action) return;
      e.preventDefault();
      if (action.type === 'flip') setRevealed((value) => !value);
      else if (!saving) void rateCurrentWord(action.grade as Grade);
    };
  });
  useEffect(() => {
    if (stage !== 'study') return;
    const onKey = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stage]);

  const settings = useSyncExternalStore(
    subscribeSettings,
    getSettingsSnapshot,
    () => DEFAULT_SETTINGS,
  );
  const backHref = roadmap ? '/' : `/hoc/${lessonNumber}`;

  return (
    <main className="fixed inset-0 z-40 flex flex-col bg-background">
      {/* Chân trang (chấm điểm/nút học) nằm trong luồng, dưới vùng cuộn: không bao giờ đè chữ trên thẻ. */}
      <div className="scroll-fade min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
        <div
          className={cn(
            'mx-auto flex min-h-full w-full max-w-2xl flex-col px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-8 sm:px-6 sm:pt-5',
            stage === 'select' ? 'md:max-w-4xl lg:max-w-6xl xl:max-w-7xl' : 'md:max-w-[760px]',
          )}
        >
          {/* Danh sách chọn từ dài hơn một màn: đầu màn dính để quay về bài hay thoát lượt mà không phải cuộn ngược. */}
          <header className="sticky top-[env(safe-area-inset-top)] z-10 -mx-4 flex min-h-12 items-center justify-between gap-3 bg-paper px-4 sm:-mx-6 sm:px-6">
            {stage === 'study' ? (
              <Button
                type="button"
                variant="outline"
                size="quiz"
                className="px-4"
                onClick={() => (roadmap ? router.push('/') : setStage('select'))}
                aria-label="Thoát lượt học, kết quả từng thẻ đã được lưu"
              >
                <ArrowLeft aria-hidden="true" />
                <span>Thoát</span>
              </Button>
            ) : (
              <Link
                href={backHref}
                className={cn(buttonVariants({ variant: 'ghost', size: 'quiz' }), '-ml-2 px-3 text-muted-foreground')}
              >
                <ChevronLeft aria-hidden="true" />
                <span>{roadmap ? 'Về Hôm nay' : `Về bài ${lessonNumber}`}</span>
              </Link>
            )}
            <div className="flex items-center gap-2">
              {stage === 'study' && (
                <Button
                  type="button"
                  variant={settings.showPitchAccent ? 'secondary' : 'ghost'}
                  className="min-h-11 rounded-full px-3 text-xs font-medium"
                  aria-pressed={settings.showPitchAccent}
                  onClick={() => saveSettings({ showPitchAccent: !settings.showPitchAccent })}
                >
                  Trọng âm
                </Button>
              )}
              <span className="truncate text-right text-sm font-medium text-muted-foreground">Bài {lessonNumber}</span>
            </div>
          </header>

          {stage === 'select' && (
            <VocabSelectStep
              lessonNumber={lessonNumber}
              lessonTitle={lessonTitle}
              entries={entriesWithProgress}
              guesses={guesses}
              availableCount={availableEntries.length}
              selectedIds={selectedIds}
              suggestedIds={initialPicked}
              selectedCount={selectedCount}
              presets={presets}
              loading={storedReviewItems === undefined}
              draft={draft}
              startDisabled={selectedCount === 0 || storedReviewItems === undefined}
              onStart={startSession}
              onApplyPreset={setPickedIds}
              onToggle={toggleWord}
              onResumeDraft={resumeDraft}
              onDiscardDraft={() => writeVocabDraft(lessonNumber, null)}
            />
          )}

          {stage === 'study' && activeWord && (
            <div className="flex flex-1 flex-col py-4">
              <div className="space-y-2">
                <div className="flex min-h-11 items-center justify-between text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">Từ {currentIndex + 1} / {sessionWords.length}</span>
                  {lastRecall && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="quiz"
                      className="-mr-2 px-3 text-sm text-primary"
                      disabled={saving}
                      onClick={undoLastRecall}
                      aria-label={`Hoàn tác lần chấm ${RATING_OPTIONS.find((o) => o.grade === lastRecall.grade)?.label ?? ''} cho thẻ trước`}
                    >
                      <Undo2 aria-hidden="true" />
                      Hoàn tác
                    </Button>
                  )}
                </div>
                {undoError && (
                  <p role="alert" className="text-sm text-destructive">
                    {undoError}
                    {saveConflict && (
                      <button type="button" className="ml-2 underline" onClick={() => window.location.reload()}>Tải lại trang</button>
                    )}
                  </p>
                )}
                <StepProgress
                  step={currentIndex}
                  done={currentIndex}
                  total={sessionWords.length}
                  label="Tiến độ học từ"
                  valueText={`Đã đánh giá ${currentIndex} trên ${sessionWords.length} từ`}
                  className="w-full"
                />
              </div>

              <section
                ref={studyContentRef}
                tabIndex={-1}
                className="flex flex-1 flex-col items-center justify-center gap-4 py-5 text-center outline-none"
                aria-live="polite"
              >
                <LazyMotion features={domMax} strict>
                  <MotionConfig reducedMotion="user">
                    <VocabCard
                      key={activeWord.targetId}
                      entry={activeWord}
                      clues={canGuess ? activeGuess?.clues : undefined}
                      trap={activeGuess?.trap}
                      revealed={revealed}
                      canSwipe={revealed && !saving}
                      dragX={dragX}
                      dragRotate={dragRotate}
                      showPitchAccent={settings.showPitchAccent}
                      lessonNumber={lessonNumber}
                      onFlip={() => setRevealed((value) => !value)}
                      onSwipeEnd={handleSwipeEnd}
                    />
                  </MotionConfig>
                </LazyMotion>

                {revealed && <VocabRatingHelp />}
              </section>

              {saveError && (
                <p role="alert" className="mx-auto w-full max-w-xl text-sm text-destructive">
                  {saveError}
                  {saveConflict && (
                    <button type="button" className="ml-2 underline" onClick={() => window.location.reload()}>Tải lại trang</button>
                  )}
                </p>
              )}
            </div>
          )}

          {stage === 'complete' && (
            <VocabComplete
              wordCount={roadmap ? Object.values(ratingCounts).reduce((n, c) => n + c, 0) : sessionWords.length}
              counts={ratingCounts}
              lessonNumber={lessonNumber}
              canUndo={Boolean(lastRecall?.record)}
              saving={saving}
              undoError={undoError}
              onUndo={undoLastRecall}
              onMore={() => (roadmap ? router.push(`/hoc/${lessonNumber}/tu-vung`) : setStage('select'))}
            />
          )}
          {roadmap && stage === 'complete' && <RoadmapReturn remaining={roadmapLeft} />}
          {roadmap && stage === 'study' && !activeWord && (
            <div className="flex flex-1 flex-col justify-center py-8">
              <RoadmapReturn remaining={roadmap.admission.launch.targetIds.length} />
            </div>
          )}
        </div>
      </div>
      {stage === 'study' && (
        <KeyHints
          items={[
            { keys: 'Space', label: 'Lật thẻ' },
            { keys: '1–4', label: 'Chấm điểm' },
          ]}
        />
      )}
      {stage === 'study' && activeWord && revealed && (
        <footer className="shrink-0 border-t border-border bg-background px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:px-6">
          <div className="mx-auto w-full max-w-2xl md:max-w-[760px]">
            <VocabRatingButtons intervals={ratingIntervals} saving={saving} onRate={rateCurrentWord} />
          </div>
        </footer>
      )}
      {stage === 'select' && (
        <footer className="shrink-0 border-t border-border bg-background px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:px-6 lg:hidden">
          <div className="mx-auto flex w-full max-w-2xl items-center gap-4 md:max-w-4xl">
            <p className="hidden shrink-0 text-sm text-muted-foreground md:block">
              Đã chọn <span className="font-semibold text-foreground">{selectedCount}</span> / {availableEntries.length} từ
            </p>
            <Button
              type="button"
              size="quiz"
              className="w-full min-w-0 md:ml-auto md:w-72"
              disabled={selectedCount === 0 || storedReviewItems === undefined}
              onClick={startSession}
            >
              {selectedCount > 0 ? `Học ${selectedCount} từ` : 'Chọn ít nhất 1 từ'}
              {selectedCount > 0 && <ChevronRight aria-hidden="true" />}
            </Button>
          </div>
        </footer>
      )}
    </main>
  );
}

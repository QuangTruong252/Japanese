'use client';

import { useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, AudioLines, Check, Puzzle } from 'lucide-react';
import { ReplaceDraftDialog, type PendingReplace } from '@/components/practice/ReplaceDraftDialog';
import { FeatureIcon, type FeatureIconName } from '@/components/FeatureIcon';
import { Accent, BackLink, BookSpread, PageTitle, PartRow, TornCard } from '@/components/PaperKit';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitleBar } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { loadComprehension, loadDictation, loadReading, loadTranslation } from '@/lib/catalogs';
import { checkpointConfig, isCheckpointPassed, selectCheckpointQuestions } from '@/lib/checkpoint';
import { createLessonComprehensionSession, findResumableComprehension } from '@/lib/comprehension-session';
import { startComprehension } from '@/lib/comprehension-store';
import { createLessonDictationSession } from '@/lib/dictation-session';
import { startDictation } from '@/lib/dictation-store';
import { CHECKPOINT_PART, LESSON_SET_PARTS, partScore, practiceConfig, readingsForLesson, selectPracticeQuestions, workParts, type PartScore, type PracticePart } from '@/lib/lesson-set';
import { loadPracticeDraft, loadSeenLessonIds, PRACTICE_DRAFT_VERSION, savePracticeDraft } from '@/lib/practice-draft';
import { DEFAULT_READING_FILTER } from '@/lib/reading';
import { readingScore } from '@/lib/reading-session';
import { openReadingSession } from '@/lib/reading-store';
import { workQuery } from '@/lib/roadmap-bridge-session';
import { createLessonTranslationSession } from '@/lib/translation-session';
import { startTranslation } from '@/lib/translation-store';
import { useCatalog } from '@/lib/use-catalog';
import type { LessonSetPart, PracticeLessonSetPart } from '@/types';
import type { ReadingPassage, ReadingSession } from '@/types/reading';
import { useLessonSet } from './useLessonSet';

const ICONS: Record<Exclude<PracticeLessonSetPart, 'comprehension' | 'particles'>, FeatureIconName> = {
  vocab: 'vocab',
  conjugation: 'verbs',
  grammar: 'grammar',
  dictation: 'listening',
  translation: 'dialogue',
  reading: 'reading',
};

const TITLES: Record<LessonSetPart, string> = {
  ...(Object.fromEntries(LESSON_SET_PARTS.map((p) => [p.part, p.title])) as Record<PracticeLessonSetPart, string>),
  [CHECKPOINT_PART]: 'Kiểm tra chốt bài',
};

const countText = (
  part: PracticeLessonSetPart,
  count: number,
  poolSize: number,
  readingDetail: string,
) => {
  if (part === 'reading') return readingDetail;
  return poolSize > count ? `${count} câu mỗi lượt · có ${poolSize} câu` : `${count} câu`;
};

function ScoreMark({
  score,
  passed = true,
  attempts,
  isRoundBased = false,
}: {
  score?: PartScore;
  passed?: boolean;
  attempts?: number;
  isRoundBased?: boolean;
}) {
  if (!score) return <span className="shrink-0 text-sm text-muted-foreground">Chưa làm</span>;
  const showAttempts = isRoundBased && attempts !== undefined && attempts > 0;
  return (
    <span className="flex shrink-0 items-center gap-1 text-sm tabular-nums text-muted-foreground">
      <span className="sr-only">
        {showAttempts
          ? `Đã làm ${attempts} lượt, lần gần nhất đúng `
          : passed
            ? 'Đã làm, đúng '
            : 'Chưa đạt, đúng '}
      </span>
      {showAttempts ? `${attempts} lượt · ${score.correct}/${score.total}` : `${score.correct}/${score.total}`}
      {passed && <Check className="size-4" aria-hidden="true" />}
    </span>
  );
}

export function LessonSetHub({ lesson }: { lesson: number }) {
  const router = useRouter();
  const assigned = workParts(workQuery(useSearchParams()) ?? '')?.[0];
  const set = useLessonSet(lesson);
  const reading = useCatalog(loadReading, lesson);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadFailed, setLoadFailed] = useState<LessonSetPart | null>(null);
  const [pendingReplace, setPendingReplace] = useState<PendingReplace | null>(null);
  const [readingPickerOpen, setReadingPickerOpen] = useState(false);

  const lessonReadings = useMemo(() => (reading.data ? readingsForLesson(lesson, reading.data.items) : []), [lesson, reading.data]);
  const readingStatusByPassage = useMemo(() => {
    const map = new Map<string, { inProgress: boolean; latestDone?: ReadingSession }>();
    for (const s of set.records?.reading ?? []) {
      if (s.lessonSet?.lesson !== lesson || s.lessonSet?.part !== 'reading') continue;
      const pid = s.passage.id;
      const entry = map.get(pid) ?? { inProgress: false };
      if (!s.completedAt) {
        entry.inProgress = true;
      } else if (!entry.latestDone || Date.parse(s.completedAt) > Date.parse(entry.latestDone.completedAt!)) {
        entry.latestDone = s;
      }
      map.set(pid, entry);
    }
    return map;
  }, [set.records, lesson]);
  const doneReadingCount = useMemo(
    () => lessonReadings.filter((p) => readingStatusByPassage.get(p.id)?.latestDone).length,
    [lessonReadings, readingStatusByPassage],
  );

  async function openReadingPassage(passage: ReadingPassage) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const session = await openReadingSession(passage, { lesson, ...DEFAULT_READING_FILTER }, reading.data!, { lesson, part: 'reading' });
      setReadingPickerOpen(false);
      router.push(`/luyen-tap/doc-hieu/phien?id=${encodeURIComponent(session.id)}`);
    } catch {
      setError('Không lưu được phiên. Hãy kiểm tra dung lượng và thử lại.');
      setBusy(false);
    }
  }

  function startPractice(part: PracticePart | typeof CHECKPOINT_PART, replace: boolean) {
    const draft = loadPracticeDraft();
    const sameSet = draft?.config?.lessonSet?.lesson === lesson && draft.config.lessonSet.part === part;
    if (draft && !sameSet && !replace) {
      setPendingReplace({
        action: `Bắt đầu phần ${TITLES[part]}`,
        confirm: () => { try { startPractice(part, true); } catch { setError('Không lưu được phiên. Hãy thử lại.'); } },
      });
      return;
    }
    if (!sameSet) {
      const questions = part === 'checkpoint'
        ? selectCheckpointQuestions(set.pool.questions, lesson)
        : selectPracticeQuestions(set.pool.questions, lesson, part, Math.random, loadSeenLessonIds(lesson, part));
      const config = part === 'checkpoint' ? checkpointConfig(lesson) : practiceConfig(lesson, part);
      const saved = savePracticeDraft({
        version: PRACTICE_DRAFT_VERSION, sessionId: crypto.randomUUID(), questions, currentIndex: 0, results: [], elapsedSec: 0,
        savedAt: Date.now(), config,
      });
      if (!saved) throw new Error('draft');
    }
    router.push(`/luyen-tap/phien?resume=${Date.now()}`);
  }

  const readingDetail = !reading.data
    ? (reading.error ? 'Chưa tải được bài đọc' : 'Đang tải bài đọc…')
    : lessonReadings.length === 1
      ? lessonReadings[0]!.titleVi
      : doneReadingCount > 0 ? `${doneReadingCount}/${lessonReadings.length} bài đọc` : `${lessonReadings.length} bài đọc`;

  async function start(part: LessonSetPart) {
    if (busy || !set.ready) return;
    if (part === 'reading' && !reading.data) {
      if (reading.error) reading.retry();
      return;
    }
    setBusy(true);
    setError('');
    setLoadFailed(null);
    const loadData = async <C,>(load: (scope: number) => Promise<C>): Promise<C | null> => {
      try {
        return await load(lesson);
      } catch {
        setError('Không tải được dữ liệu câu hỏi. Hãy kiểm tra kết nối rồi thử lại.');
        setLoadFailed(part);
        setBusy(false);
        return null;
      }
    };
    try {
      const records = set.records!;
      if (part === 'vocab' || part === 'particles' || part === 'conjugation' || part === 'grammar' || part === 'checkpoint') {
        startPractice(part, false);
        setBusy(false);
        return;
      }
      if (part === 'dictation') {
        const existing = records.dictation.find((s) => s.lessonSet?.part === part && !s.completedAt);
        const data = existing ? null : await loadData(loadDictation);
        if (!existing && !data) return;
        const session = existing ?? await startDictation(createLessonDictationSession(lesson, data!));
        router.push(`/nghe-moi-ngay/phien?id=${encodeURIComponent(session.id)}`);
      } else if (part === 'translation') {
        const existing = records.translation.find((s) => s.lessonSet?.part === part && !s.completedAt);
        const data = existing ? null : await loadData(loadTranslation);
        if (!existing && !data) return;
        const session = existing ?? await startTranslation(createLessonTranslationSession(lesson, data!, new Date(), Math.random, loadSeenLessonIds(lesson, 'translation')));
        router.push(`/luyen-tap/dich-cau/phien?id=${encodeURIComponent(session.id)}`);
      } else if (part === 'comprehension') {
        const data = await loadData(loadComprehension);
        if (!data) return;
        const session = findResumableComprehension(records.comprehension, data) ?? await startComprehension(createLessonComprehensionSession(lesson, data));
        router.push(`/luyen-tap/nghe-hieu/phien?id=${encodeURIComponent(session.id)}`);
      } else {
        if (lessonReadings.length > 1) {
          setBusy(false);
          setReadingPickerOpen(true);
          return;
        }
        const passage = lessonReadings[0];
        if (!passage) throw new Error('reading');
        const session = await openReadingSession(passage, { lesson, ...DEFAULT_READING_FILTER }, reading.data!, { lesson, part });
        router.push(`/luyen-tap/doc-hieu/phien?id=${encodeURIComponent(session.id)}`);
      }
    } catch {
      setError('Không lưu được phiên. Hãy kiểm tra dung lượng và thử lại.');
      setBusy(false);
    }
  }

  const { counts, poolSizes, parts, scores, attempts, weakest, done } = set;
  const assignedPart = parts.find((part) => part === assigned);
  const next = assignedPart ?? set.next;
  const checkpointScore = set.records ? partScore(lesson, CHECKPOINT_PART, set.records) : undefined;
  const checkpointPassed = isCheckpointPassed(checkpointScore);
  const checkpointCount = useMemo(
    () => (set.counts ? selectCheckpointQuestions(set.pool.questions, lesson).length : 0),
    [set.counts, set.pool.questions, lesson],
  );
  const recommendCheckpoint = checkpointCount > 0 && (assigned === CHECKPOINT_PART || (next === null && !checkpointPassed));
  const focus = next ?? weakest;
  const focusScore = focus ? scores[focus] : undefined;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-3 sm:px-6 lg:max-w-[1200px] lg:px-8">
      <BackLink href={`/hoc/${lesson}`} label={`Bài ${lesson}`} />
      {set.error ? (
        <div role="alert" className="space-y-4 py-8">
          <p>Không đọc được dữ liệu bài tập.</p>
          <Button variant="outline" onClick={set.retry}>Thử lại</Button>
        </div>
      ) : !set.ready || !counts ? (
        <div aria-busy="true" className="space-y-6"><Skeleton className="h-10 w-56" /><Skeleton className="h-48 w-full rounded-xl" /></div>
      ) : (
        <BookSpread
          leftWidth="narrow"
          sticky="left"
          stickyTop="4.25rem"
          className="max-lg:space-y-6"
          left={
            <div className="space-y-6">
              <div className="relative">
                <PageTitle title={`Bài tập bài ${lesson}`} meta={`${done}/${parts.length} phần đã làm`} />
                <Accent kind="sprig-right" className="-top-3 right-0 block w-28 sm:w-32" />
              </div>
              {(recommendCheckpoint || focus) && (
                <TornCard className="flex flex-col gap-4">
                  <p className="font-serif text-sm font-bold tracking-wide text-primary">
                    {next || recommendCheckpoint ? '/ Tiếp theo /' : '/ Xong /'}
                  </p>
                  {recommendCheckpoint ? (
                    <>
                      <div>
                        <h2 className="font-serif text-2xl font-semibold text-foreground">{TITLES[CHECKPOINT_PART]}</h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {checkpointScore
                            ? `Lần trước · ${checkpointScore.correct}/${checkpointScore.total} · Cần từ 80%`
                            : `${checkpointCount} câu tổng hợp`}
                        </p>
                      </div>
                      <Button size="quiz" className="w-full font-semibold" disabled={busy} onClick={() => void start(CHECKPOINT_PART)}>
                        {busy ? 'Đang mở…' : checkpointScore ? 'Làm lại' : 'Bắt đầu'}
                        <ArrowRight aria-hidden="true" />
                      </Button>
                    </>
                  ) : (
                    focus && (
                      <>
                        <div>
                          <h2 className="font-serif text-2xl font-semibold text-foreground">{TITLES[focus]}</h2>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {next || !focusScore ? countText(focus, counts[focus], poolSizes?.[focus] ?? counts[focus], readingDetail) : `Điểm thấp nhất · ${focusScore.correct}/${focusScore.total}`}
                          </p>
                        </div>
                        <Button size="quiz" className="w-full font-semibold" disabled={busy} onClick={() => void start(focus)}>
                          {busy ? 'Đang mở…' : next ? 'Bắt đầu' : 'Làm lại'}
                          <ArrowRight aria-hidden="true" />
                        </Button>
                      </>
                    )
                  )}
                </TornCard>
              )}
              {error && (
                <div role="alert" className="flex flex-col items-start gap-3 text-sm text-destructive">
                  <p>✕ {error}</p>
                  {loadFailed && <Button variant="outline" disabled={busy} onClick={() => void start(loadFailed)}>Thử lại</Button>}
                </div>
              )}
              {reading.error && parts.includes('reading') && (
                <div role="alert" className="flex flex-col items-start gap-3 text-sm text-destructive">
                  <p>✕ Không tải được bài đọc. Các phần khác vẫn dùng được. Hãy kiểm tra kết nối rồi thử lại.</p>
                  <Button variant="outline" onClick={reading.retry}>Thử lại</Button>
                </div>
              )}
            </div>
          }
          right={
            <div>
              <ul className="space-y-2">
                {parts.map((part) => {
                  const poolSize = poolSizes?.[part] ?? counts[part];
                  const isRoundBased = part !== 'reading' && poolSize > counts[part];
                  return (
                  <li key={part}>
                    <PartRow
                      onClick={() => void start(part)}
                      icon={
                        part === 'comprehension' ? (
                          <AudioLines />
                        ) : part === 'particles' ? (
                          <Puzzle />
                        ) : (
                          <FeatureIcon name={ICONS[part]} />
                        )
                      }
                      title={TITLES[part]}
                      detail={countText(part, counts[part], poolSize, readingDetail)}
                      trailing={<ScoreMark score={scores[part]} attempts={attempts[part]} isRoundBased={isRoundBased} />}
                    />
                  </li>
                  );
                })}
              </ul>
              {checkpointCount > 0 && (
                <div className="mt-3 border-t border-border pt-3">
                  <PartRow
                    onClick={() => void start(CHECKPOINT_PART)}
                    icon={<FeatureIcon name="practice" />}
                    title={TITLES[CHECKPOINT_PART]}
                    detail={`${checkpointCount} câu tổng hợp`}
                    trailing={<ScoreMark score={checkpointScore} passed={checkpointPassed} />}
                  />
                </div>
              )}
            </div>
          }
        />
      )}
      <Dialog open={readingPickerOpen} onOpenChange={setReadingPickerOpen}>
        <DialogContent showCloseButton={false} className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
          <DialogTitleBar>{`Đọc hiểu bài ${lesson}`}</DialogTitleBar>
          <ul className="space-y-2">
            {lessonReadings.map((passage) => {
              const st = readingStatusByPassage.get(passage.id);
              const doneScore = st?.latestDone ? readingScore(st.latestDone) : undefined;
              const kindLabel = passage.source.kind === 'minna-dialogue' ? 'Hội thoại' : 'Đoạn văn';
              return (
                <li key={passage.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void openReadingPassage(passage)}
                    className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-60"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="block text-xs font-medium text-muted-foreground">{kindLabel}</span>
                      <span className="mt-0.5 block font-medium text-foreground">{passage.titleVi}</span>
                    </div>
                    {st?.inProgress ? (
                      <span className="shrink-0 text-sm font-medium text-primary">Đang dở</span>
                    ) : doneScore ? (
                      <span className="flex shrink-0 items-center gap-1 text-sm tabular-nums text-success">
                        <span className="sr-only">Đã đọc, đúng </span>
                        {doneScore.correct}/{doneScore.total}
                        <Check className="size-4" aria-hidden="true" />
                      </span>
                    ) : (
                      <span className="shrink-0 text-sm text-muted-foreground">Chưa đọc</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </DialogContent>
      </Dialog>

      <ReplaceDraftDialog pending={pendingReplace} onClose={() => setPendingReplace(null)} />
    </main>
  );
}

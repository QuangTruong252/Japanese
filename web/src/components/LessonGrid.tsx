'use client';

import { useState, useMemo, useRef, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { countLearnedByLesson, pickActiveLesson } from '@/lib/stats';
import { DEFAULT_SETTINGS, getSettingsSnapshot, subscribeSettings } from '@/lib/settings';
import { useActiveDrafts } from '@/lib/active-drafts';
import type { LessonSummary } from '@/lib/lessons';
import type { IllustrationAsset } from '@/types';
import { ArrowRight, Check, Play, Search, X } from 'lucide-react';
import {
  CHECKPOINT_PART,
  LESSON_SET_PARTS,
  latestResults,
  partScore,
  partScores,
  type LessonSetRecords,
  type PartScore,
} from '@/lib/lesson-set-core';
import { expectedLessonPartCount } from '@/lib/lesson-parts';
import {
  getLessonCompletionState,
  isCheckpointPassed,
  type LessonCompletionState,
} from '@/lib/lesson-progress';
import { cn } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Furigana } from '@/components/Furigana';
import { Illustration } from '@/components/Illustration';
import { BookSpread, Chip, PartRow, Ribbon, SoftScene, TornCard } from '@/components/PaperKit';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import { FeatureIcon } from '@/components/FeatureIcon';
import { formatOptionalBrackets, stripFurigana } from '@/lib/japanese';
import { LAST_LESSON, LAST_N5_LESSON } from '@/lib/lesson-range';

const FALLBACK_SCENE_COVER: IllustrationAsset = {
  src: '/assets/illustrations/scenes/self-introduction-v1.webp',
  width: 800,
  height: 600,
  alt: {
    vi: '',
  },
};

const GROUP_SIZE = 5;

/** Chặng = 5 bài liền nhau. Mỗi lần màn chỉ hiện một chặng để không phải cuộn qua cả 50 bài. */
const LESSON_GROUPS = Array.from({ length: LAST_LESSON / GROUP_SIZE }, (_, i) => {
  const min = i * GROUP_SIZE + 1;
  const max = min + GROUP_SIZE - 1;
  return { min, max, range: `${min}–${max}`, level: max <= LAST_N5_LESSON ? 'N5' : 'N4' };
});
const LEVELS = ['N5', 'N4'];
const groupOf = (lesson: number) =>
  LESSON_GROUPS[Math.ceil(lesson / GROUP_SIZE) - 1] ?? LESSON_GROUPS[0];

// Chặng xem gần nhất, sống tới khi tải lại trang: mở một bài rồi quay lại thì vẫn đứng ở chặng đó
let lastViewedGroup: number | null = null;
const rememberGroup = (min: number) => {
  lastViewedGroup = min;
};

const LESSON_SET_PART_KEYS = LESSON_SET_PARTS.map((p) => p.part);

// Tâm thẻ theo bề ngang khối lộ trình: thẻ rộng 78%, lệch trái thì tâm 39%, lệch phải thì 61%
const centerX = (index: number) => (index % 2 === 0 ? 39 : 61);

/** Nét nối giữa các thẻ; bài đã học thì tô đỏ, còn lại xám nhạt. */
function RoadLine({
  d,
  height,
  learned,
  className,
}: {
  d: string;
  height: number;
  learned: boolean;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      className={cn('block w-full', className)}
    >
      <path
        d={d}
        fill="none"
        strokeWidth={4}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        className={learned ? 'stroke-primary/60' : 'stroke-muted-foreground/30'}
      />
    </svg>
  );
}

export function LessonGrid({ summaries }: { summaries: LessonSummary[] }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  // Chưa chọn chặng thì theo bài đang học (bài này đến muộn vì dữ liệu ôn tải bất đồng bộ)
  const [pickedGroup, setPickedGroup] = useState(lastViewedGroup);
  const roadRef = useRef<HTMLElement>(null);

  // Lắng nghe các nháp dở dang
  const drafts = useActiveDrafts();

  // 1 query cho cả danh sách: danh sách targetId từ vựng đã vào lịch ôn
  const targetIds = useLiveQuery(
    () => db.reviewItems.where('targetId').startsWith('vocab-').primaryKeys(),
    [],
    [] as string[],
  );
  const learnedByLesson = useMemo(() => countLearnedByLesson(targetIds ?? []), [targetIds]);

  // 1 query cho toàn bộ phiên Bài tập & kết quả chốt bài đồng bộ
  const setRecords = useLiveQuery(async (): Promise<LessonSetRecords> => {
    const [practice, dictation, comprehension, translation, reading, remote] = await Promise.all([
      db.practiceSessions.filter((s) => Boolean(s.lessonSet)).toArray(),
      db.dictationSessions.filter((s) => Boolean(s.lessonSet)).toArray(),
      db.comprehensionSessions.filter((s) => Boolean(s.lessonSet)).toArray(),
      db.translationSessions.filter((s) => Boolean(s.lessonSet)).toArray(),
      db.readingSessions.filter((s) => Boolean(s.lessonSet)).toArray(),
      db.lessonSetResults.toArray(),
    ]);
    return { practice, dictation, comprehension, translation, reading, remote };
  }, []);

  const { checkpointByLesson, practiceDoneByLesson } = useMemo(() => {
    const checkpoint = new Map<number, PartScore>();
    const done = new Map<number, number>();
    if (!setRecords) return { checkpointByLesson: checkpoint, practiceDoneByLesson: done };

    const lessonsWithActivity = new Set<number>();
    for (const r of latestResults(setRecords)) lessonsWithActivity.add(r.lesson);
    for (const r of setRecords.remote ?? []) lessonsWithActivity.add(r.lesson);

    for (const lesson of lessonsWithActivity) {
      const cp = partScore(lesson, CHECKPOINT_PART, setRecords);
      if (cp) checkpoint.set(lesson, cp);

      const scores = partScores(lesson, LESSON_SET_PART_KEYS, setRecords);
      const count = Object.keys(scores).length;
      if (count > 0) done.set(lesson, count);
    }
    return { checkpointByLesson: checkpoint, practiceDoneByLesson: done };
  }, [setRecords]);

  const { learnedThroughLesson } = useSyncExternalStore(
    subscribeSettings,
    getSettingsSnapshot,
    () => DEFAULT_SETTINGS,
  );

  // Phân loại trạng thái các bài học
  const lessonStats = useMemo(() => {
    let completed = 0;
    let inProgress = 0;
    let notStarted = 0;

    for (const s of summaries) {
      const state = getLessonCompletionState({
        lesson: s.number,
        vocabLearned: learnedByLesson.get(s.number) ?? 0,
        vocabTotal: s.vocabCount,
        practiceDone: practiceDoneByLesson.get(s.number) ?? 0,
        checkpointScore: checkpointByLesson.get(s.number),
        learnedThroughLesson,
      });
      if (state === 'completed') {
        completed++;
      } else if (state === 'in-progress' || state === 'awaiting-checkpoint') {
        inProgress++;
      } else {
        notStarted++;
      }
    }

    const activeNum = pickActiveLesson(summaries, learnedByLesson, learnedThroughLesson);

    return {
      completed,
      inProgress,
      notStarted,
      activeLessonNum: activeNum,
    };
  }, [summaries, learnedByLesson, practiceDoneByLesson, checkpointByLesson, learnedThroughLesson]);

  const isAllLearned = summaries.length > 0 && lessonStats.completed >= summaries.length;
  const isNewLearner =
    lessonStats.completed === 0 &&
    lessonStats.inProgress === 0 &&
    learnedThroughLesson === 0 &&
    (targetIds?.length ?? 0) === 0;

  // Bài đang học: nếu đã học hết tất cả bài thì hiển thị bài cuối cùng
  const activeLessonNum = isAllLearned
    ? (summaries[summaries.length - 1]?.number ?? LAST_LESSON)
    : lessonStats.activeLessonNum;
  const activeSummary = summaries.find((s) => s.number === activeLessonNum) ?? summaries[0];
  const learnedInActive = learnedByLesson.get(activeLessonNum) ?? 0;
  const totalInActive = activeSummary?.vocabCount ?? 0;
  const activeVocabDraft = drafts.vocabDraft?.lesson === activeLessonNum ? drafts.vocabDraft : null;

  const searching = searchQuery.trim() !== '';
  const group = groupOf(pickedGroup ?? activeLessonNum);
  const nextGroup = LESSON_GROUPS[LESSON_GROUPS.indexOf(group) + 1];

  const showGroup = (min: number) => {
    rememberGroup(min);
    setPickedGroup(min);
  };
  // Đổi trình độ thì vào chặng đang học nếu có, không thì chặng đầu của trình độ đó
  const showLevel = (level: string) => {
    const active = groupOf(activeLessonNum);
    showGroup(
      (active.level === level ? active : LESSON_GROUPS.find((g) => g.level === level)!).min,
    );
  };
  const rememberLesson = (n: number) => () => rememberGroup(groupOf(n).min);

  // Có chữ lọc thì tìm trong cả 50 bài, không thì chỉ hiện chặng đang chọn
  const visibleSummaries = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return summaries.filter((s) => s.number >= group.min && s.number <= group.max);

    return summaries.filter((s) => {
      const matchNumber = String(s.number) === q || `bài ${s.number}`.includes(q);
      const matchVi = s.title?.vi?.toLowerCase().includes(q);
      const rawJp = s.jpTitle?.toLowerCase() ?? '';
      const strippedJp = s.jpTitle
        ? stripFurigana(formatOptionalBrackets(s.jpTitle)).toLowerCase()
        : '';
      const matchJp = rawJp.includes(q) || strippedJp.includes(q);
      const matchDesc = s.description?.vi?.toLowerCase().includes(q);
      return matchNumber || matchVi || matchJp || matchDesc;
    });
  }, [summaries, searchQuery, group]);

  let ctaText: string;
  let ctaHref: string;

  if (isAllLearned) {
    ctaText = `Ôn lại Bài ${activeLessonNum}`;
    ctaHref = `/hoc/${activeLessonNum}`;
  } else if (activeVocabDraft) {
    ctaText = `Tiếp tục từ vựng (${activeVocabDraft.currentWordIndex}/${activeVocabDraft.totalWords})`;
    ctaHref = activeVocabDraft.resumeHref;
  } else if (isNewLearner) {
    ctaText = 'Bắt đầu Bài 1';
    ctaHref = '/hoc/1';
  } else {
    ctaText = `Tiếp tục Bài ${activeLessonNum}`;
    ctaHref = `/hoc/${activeLessonNum}`;
  }

  const sceneCover = activeSummary?.cover ?? FALLBACK_SCENE_COVER;

  const getCompletionState = (s: LessonSummary): LessonCompletionState =>
    getLessonCompletionState({
      lesson: s.number,
      vocabLearned: learnedByLesson.get(s.number) ?? 0,
      vocabTotal: s.vocabCount,
      practiceDone: practiceDoneByLesson.get(s.number) ?? 0,
      checkpointScore: checkpointByLesson.get(s.number),
      learnedThroughLesson,
    });

  // Xem trước chỉ có từ `lg` và luôn là một bài đang hiện trong danh sách: bài vừa bấm, bài đang học, rồi bài đầu
  const [pickedLesson, setPickedLesson] = useState<number | null>(null);
  const isVisible = (n: number | null) => visibleSummaries.some((s) => s.number === n);
  const selectedNum =
    pickedLesson !== null && isVisible(pickedLesson)
      ? pickedLesson
      : isVisible(activeLessonNum)
        ? activeLessonNum
        : (visibleSummaries[0]?.number ?? activeLessonNum);
  const selectedSummary = summaries.find((s) => s.number === selectedNum) ?? activeSummary;
  const selectedLearned = learnedByLesson.get(selectedSummary?.number ?? 0) ?? 0;
  const selectedTotal = selectedSummary?.vocabCount ?? 0;
  const selectedIsActive = selectedSummary?.number === activeLessonNum;
  const selectedState = selectedSummary ? getCompletionState(selectedSummary) : 'not-started';
  const selectedCta = selectedIsActive
    ? { text: ctaText, href: ctaHref }
    : selectedState === 'completed'
      ? { text: `Ôn lại Bài ${selectedSummary.number}`, href: `/hoc/${selectedSummary.number}` }
      : {
          text: `${selectedState === 'in-progress' || selectedState === 'awaiting-checkpoint' ? 'Tiếp tục' : 'Bắt đầu'} Bài ${selectedSummary.number}`,
          href: `/hoc/${selectedSummary.number}`,
        };

  const filterInput = (id: string, className?: string, onClose?: () => void) => (
    <div className={cn('relative', className)}>
      <Search
        className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        id={id}
        type="text"
        autoFocus={onClose !== undefined}
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder="Lọc bài học..."
        aria-label="Lọc bài học"
        className="h-12 rounded-xl border-border bg-card pl-11 pr-12 text-base md:text-base dark:bg-card"
      />
      {(searchQuery || onClose) && (
        <button
          type="button"
          onClick={() => {
            setSearchQuery('');
            onClose?.();
          }}
          className="absolute right-0 top-1/2 inline-flex size-12 -translate-y-1/2 items-center justify-center rounded-r-xl text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring"
          aria-label={onClose ? 'Đóng bộ lọc' : 'Xóa bộ lọc'}
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );

  const levelTabs = (className?: string) => (
    <TabsList aria-label="Chọn trình độ" className={className}>
      {LEVELS.map((level) => {
        const lessons = summaries.filter((s) => groupOf(s.number).level === level);
        const done = lessons.filter((s) => getCompletionState(s) === 'completed').length;
        return (
          <TabsTab key={level} value={level}>
            {level}
            <span className="ml-1.5 font-normal tabular-nums">
              {done}/{lessons.length}
              <span className="sr-only"> bài đã học</span>
            </span>
          </TabsTab>
        );
      })}
    </TabsList>
  );

  const groupChips = (
    <div role="group" aria-label="Chọn chặng" className="grid grid-cols-5 gap-1.5">
      {LESSON_GROUPS.filter((g) => g.level === group.level).map((g) => (
        <Chip
          key={g.min}
          pressed={g === group}
          onClick={() => showGroup(g.min)}
          className="justify-center px-0 tabular-nums"
        >
          <span className="sr-only">Bài </span>
          {g.range}
        </Chip>
      ))}
    </div>
  );

  const noMatch = (
    <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border bg-card/50 px-4 py-10 text-center">
      <p className="text-base font-semibold text-foreground">Không có bài khớp</p>
      <button
        type="button"
        onClick={() => setSearchQuery('')}
        className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}
      >
        Xóa bộ lọc
      </button>
    </div>
  );

  const wideLeft = (
    <>
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-foreground">
            Học bài
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {summaries.length} bài · đã học {lessonStats.completed}
          </p>
        </div>
        {filterInput('lesson-filter-wide', 'w-64 shrink-0')}
      </header>

      {/* Tablet: thẻ bài đang học đứng đầu (PC thì bài đang học nằm ở trang phải) */}
      <div className="mt-5 lg:hidden">
        <TornCard className="grid items-center gap-5 md:grid-cols-2 md:gap-6">
          <SoftScene
            asset={sceneCover}
            sizes="(min-width: 768px) 360px, 100vw"
            imageClassName="h-44 object-center"
          />
          <div className="min-w-0">
            <p className="font-serif text-sm font-bold text-primary">Bài {activeLessonNum}</p>
            {activeSummary?.jpTitle && (
              <Furigana
                text={formatOptionalBrackets(activeSummary.jpTitle)}
                zoomable={false}
                className="jp-display mt-1 block text-3xl font-bold text-foreground"
              />
            )}
            <p className="mt-1 font-serif text-lg text-muted-foreground">
              {activeSummary?.title?.vi}
            </p>
            <div className="mt-3 flex items-center gap-3">
              <Progress
                value={learnedInActive}
                max={Math.max(1, totalInActive)}
                getAriaValueText={() =>
                  `${learnedInActive} trên ${totalInActive} từ đã vào lịch ôn`
                }
                className="min-w-0 flex-1"
              />
              <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                {learnedInActive}/{totalInActive} từ
              </span>
            </div>
            <Link
              href={ctaHref}
              className={cn(
                buttonVariants({ variant: isAllLearned ? 'secondary' : 'default', size: 'quiz' }),
                'mt-4 h-auto min-h-12 w-full py-3 font-semibold',
              )}
            >
              <span className="whitespace-normal text-center">{ctaText}</span>
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </TornCard>
      </div>

      <Tabs value={group.level} onValueChange={showLevel} className="mt-5">
        {!searching && levelTabs()}
        <TabsPanel value={group.level} className="outline-none">
          {!searching && <div className="mt-2">{groupChips}</div>}
          <section aria-label="Mục lục bài học" className="mt-4">
            {visibleSummaries.length === 0
              ? noMatch
              : LESSON_GROUPS.map((g) => {
                  const groupLessons = visibleSummaries.filter(
                    (s) => s.number >= g.min && s.number <= g.max,
                  );
                  if (groupLessons.length === 0) return null;
                  return (
                    <div key={g.min}>
                      {/* Ngoài lúc lọc, chặng đã nằm ở hàng chọn phía trên nên không nhắc lại */}
                      {searching && (
                        <h2 className="mt-5 border-b border-border pb-1.5 font-serif text-sm font-semibold text-primary">
                          / {g.level} · Bài {g.range} /
                        </h2>
                      )}
                      <ol>
                        {groupLessons.map((s) => {
                          const learned = learnedByLesson.get(s.number) ?? 0;
                          const completionState = getCompletionState(s);
                          const isCompleted = completionState === 'completed';
                          const isCurrent = !isAllLearned && s.number === activeLessonNum;
                          const isSelected = s.number === selectedNum;
                          const body = (
                            <>
                              <span className="w-9 text-center font-serif text-3xl font-semibold tabular-nums text-foreground">
                                {s.number}
                              </span>
                              <Illustration
                                asset={s.cover ?? FALLBACK_SCENE_COVER}
                                sizes="112px"
                                className="h-[5.25rem] w-28 shrink-0 rounded-md bg-secondary object-cover dark:brightness-[0.88]"
                              />
                              <span className="min-w-0 flex-1">
                                {s.jpTitle && (
                                  <span className="jp block font-medium text-foreground">
                                    <Furigana
                                      text={formatOptionalBrackets(s.jpTitle)}
                                      zoomable={false}
                                    />
                                  </span>
                                )}
                                <span
                                  className={cn(
                                    'block text-sm',
                                    s.jpTitle
                                      ? 'text-muted-foreground'
                                      : 'font-semibold text-foreground',
                                  )}
                                >
                                  {s.title.vi}
                                </span>
                              </span>
                              <span className="sr-only">
                                {isCompleted
                                  ? ', Đã học'
                                  : completionState === 'awaiting-checkpoint'
                                    ? ', Chờ chốt bài'
                                    : isCurrent
                                      ? `, Đang học, ${learned}/${s.vocabCount} từ`
                                      : learned > 0
                                        ? `, ${learned}/${s.vocabCount} từ`
                                        : ', Chưa học'}
                              </span>
                              <span
                                aria-hidden="true"
                                className="flex shrink-0 justify-end text-sm tabular-nums text-muted-foreground"
                              >
                                {isCompleted ? (
                                  <span className="flex size-5 items-center justify-center rounded-full bg-success text-success-foreground">
                                    <Check className="size-3 stroke-[3]" />
                                  </span>
                                ) : completionState === 'awaiting-checkpoint' ? (
                                  <span className="whitespace-nowrap rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-primary">
                                    Chờ chốt
                                  </span>
                                ) : learned > 0 ? (
                                  `${learned}/${s.vocabCount}`
                                ) : (
                                  <span className="size-5 rounded-full border-2 border-muted-foreground/40" />
                                )}
                              </span>
                            </>
                          );
                          const rowClass =
                            'min-h-[4.5rem] w-full items-center gap-3 rounded-lg px-3 py-2 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring';
                          return (
                            <li
                              key={s.number}
                              className={cn(
                                'relative border-b border-border/60 last:border-b-0',
                                isCurrent && 'max-lg:rounded-lg max-lg:bg-accent',
                                isSelected && 'lg:rounded-lg lg:bg-accent',
                              )}
                            >
                              {isCurrent && <Ribbon className="top-3 lg:hidden" />}
                              {isSelected && <Ribbon className="top-3 hidden lg:block" />}
                              <Link
                                href={`/hoc/${s.number}`}
                                onClick={rememberLesson(s.number)}
                                aria-current={isCurrent ? 'step' : undefined}
                                className={cn('flex lg:hidden', rowClass)}
                              >
                                {body}
                              </Link>
                              {/* Từ `lg`: hàng là nút chọn xem trước, link "Mở bài" nằm riêng bên cạnh */}
                              <div className="hidden items-center lg:flex">
                                <button
                                  type="button"
                                  onClick={() => setPickedLesson(s.number)}
                                  aria-current={isSelected ? 'true' : undefined}
                                  className={cn('flex', rowClass)}
                                >
                                  {body}
                                </button>
                                <Link
                                  href={`/hoc/${s.number}`}
                                  onClick={rememberLesson(s.number)}
                                  aria-label={`Mở Bài ${s.number}`}
                                  className="mr-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring"
                                >
                                  <ArrowRight className="size-5" aria-hidden="true" />
                                </Link>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  );
                })}
          </section>
        </TabsPanel>
      </Tabs>
    </>
  );

  const widePreview = selectedSummary && (
    <section aria-label={`Xem trước Bài ${selectedSummary.number}`} className="hidden lg:block">
      <div className="tilt-hover">
        <SoftScene
          asset={selectedSummary.cover ?? FALLBACK_SCENE_COVER}
          sizes="(min-width: 1280px) 460px, 40vw"
          imageClassName="h-56 object-center xl:h-64"
        />
      </div>
      <p className="mt-5 font-serif text-sm font-bold text-primary">Bài {selectedSummary.number}</p>
      {selectedSummary.jpTitle && (
        <Furigana
          text={formatOptionalBrackets(selectedSummary.jpTitle)}
          zoomable={false}
          className="jp-display mt-1 block text-3xl font-bold text-foreground xl:text-4xl"
        />
      )}
      <p className="mt-1 font-serif text-xl text-muted-foreground">{selectedSummary.title.vi}</p>
      <div className="mt-4 flex items-center gap-3">
        <Progress
          value={selectedLearned}
          max={Math.max(1, selectedTotal)}
          getAriaValueText={() => `${selectedLearned} trên ${selectedTotal} từ đã vào lịch ôn`}
          className="min-w-0 flex-1"
        />
        <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
          {selectedLearned}/{selectedTotal} từ
        </span>
      </div>
      <Link
        href={selectedCta.href}
        className={cn(
          buttonVariants({ size: 'quiz' }),
          'mt-4 h-auto min-h-12 w-full py-3 font-semibold',
        )}
      >
        <span className="whitespace-normal text-center">{selectedCta.text}</span>
        <ArrowRight aria-hidden="true" />
      </Link>
      <div className="mt-4 space-y-2">
        <PartRow
          href={`/hoc/${selectedSummary.number}/tu-vung`}
          icon={<FeatureIcon name="vocab" />}
          title="Từ vựng"
          detail={`${selectedSummary.vocabCount} từ`}
        />
        <PartRow
          href={`/hoc/${selectedSummary.number}#ngu-phap`}
          icon={<FeatureIcon name="grammar" />}
          title="Ngữ pháp"
          detail={`${selectedSummary.grammarCount} mẫu`}
        />
        {selectedSummary.dialogueCount > 0 && (
          <PartRow
            href={`/hoc/${selectedSummary.number}#hoi-thoai`}
            icon={<FeatureIcon name="dialogue" />}
            title="Hội thoại"
            detail={`${selectedSummary.dialogueCount} tình huống`}
          />
        )}
        <PartRow
          href={`/hoc/${selectedSummary.number}/bai-tap`}
          icon={<FeatureIcon name="practice" />}
          title="Bài tập"
          detail={
            isCheckpointPassed(checkpointByLesson.get(selectedSummary.number))
              ? 'Đã chốt ✓'
              : (practiceDoneByLesson.get(selectedSummary.number) ?? 0) > 0
                ? `${practiceDoneByLesson.get(selectedSummary.number)}/${expectedLessonPartCount(selectedSummary.number)} phần`
                : `${expectedLessonPartCount(selectedSummary.number)} phần`
          }
        />
      </div>
    </section>
  );

  return (
    <>
      <main className="mx-auto w-full max-w-5xl px-4 pb-12 pt-3 sm:px-6 md:hidden">
        <header className="flex items-baseline justify-between gap-3">
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
            Học bài
          </h1>
          <p className="text-sm tabular-nums text-muted-foreground">
            đã học {lessonStats.completed}/{summaries.length}
          </p>
        </header>

        <section aria-label="Bài đang học" className="mt-4">
          <TornCard>
            <p className="font-serif text-sm font-bold text-primary">Bài {activeLessonNum}</p>
            {activeSummary?.jpTitle && (
              <Furigana
                text={formatOptionalBrackets(activeSummary.jpTitle)}
                zoomable={false}
                className="jp-display mt-1 block text-2xl font-bold text-foreground"
              />
            )}
            <p className="mt-1 text-sm text-muted-foreground">{activeSummary?.title?.vi}</p>
            <div className="mt-4 flex items-center gap-3">
              <Progress
                value={learnedInActive}
                max={Math.max(1, totalInActive)}
                getAriaValueText={() =>
                  `${learnedInActive} trên ${totalInActive} từ đã vào lịch ôn`
                }
                className="min-w-0 flex-1"
              />
              <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                {learnedInActive}/{totalInActive} từ
              </span>
            </div>
            <Link
              href={ctaHref}
              className={cn(
                buttonVariants({
                  variant: isAllLearned ? 'secondary' : 'default',
                  size: 'quiz',
                }),
                'mt-5 h-auto min-h-12 w-full py-3 font-semibold',
              )}
            >
              <span className="whitespace-normal text-center">{ctaText}</span>
              <ArrowRight aria-hidden="true" />
            </Link>
          </TornCard>
        </section>

        <Tabs value={group.level} onValueChange={showLevel} className="mt-6">
          {searchOpen ? (
            filterInput('lesson-filter', undefined, () => setSearchOpen(false))
          ) : (
            <div className="flex items-center gap-2">
              {levelTabs('min-w-0 flex-1')}
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Lọc bài học"
                className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring"
              >
                <Search className="size-5" aria-hidden="true" />
              </button>
            </div>
          )}
          <TabsPanel value={group.level} className="outline-none">
            {!searching && <div className="mt-2">{groupChips}</div>}
            <section
              ref={roadRef}
              tabIndex={-1}
              aria-label="Lộ trình bài học"
              className="mt-4 scroll-mt-4 outline-none"
            >
              {visibleSummaries.length === 0 ? (
                noMatch
              ) : (
                <div className="mx-auto max-w-md">
                  {LESSON_GROUPS.map((g) => {
                    const groupLessons = visibleSummaries.filter(
                      (s) => s.number >= g.min && s.number <= g.max,
                    );
                    if (groupLessons.length === 0) return null;
                    const firstIndex = visibleSummaries.indexOf(groupLessons[0]);
                    const prevLesson = visibleSummaries[firstIndex - 1];

                    return (
                      <div key={g.min}>
                        {prevLesson ? (
                          // Nét đi từ thẻ cuối nhóm trước, qua mốc ở tâm, tới thẻ đầu nhóm sau; mốc có nền giấy nên nằm "trên đường"
                          <div className="relative flex h-14 items-center justify-center">
                            <RoadLine
                              d={`M ${centerX(firstIndex - 1)} 0 C ${centerX(firstIndex - 1)} 14 50 14 50 28 C 50 42 ${centerX(firstIndex)} 42 ${centerX(firstIndex)} 56`}
                              height={56}
                              learned={getCompletionState(prevLesson) === 'completed'}
                              className="absolute inset-0 size-full"
                            />
                            <h2 className="relative bg-background px-3 font-serif text-sm font-semibold text-muted-foreground">
                              {g.level} · Bài {g.range}
                            </h2>
                          </div>
                        ) : (
                          searching && (
                            <h2 className="mx-auto mb-3 w-fit bg-background px-3 font-serif text-sm font-semibold text-muted-foreground">
                              {g.level} · Bài {g.range}
                            </h2>
                          )
                        )}
                        <ol>
                          {groupLessons.map((s, i) => {
                            const index = firstIndex + i;
                            const learned = learnedByLesson.get(s.number) ?? 0;
                            const completionState = getCompletionState(s);
                            const isCompleted = completionState === 'completed';
                            const isCurrent = !isAllLearned && s.number === activeLessonNum;

                            return (
                              <li key={s.number}>
                                <Link
                                  href={`/hoc/${s.number}`}
                                  onClick={rememberLesson(s.number)}
                                  className={cn(
                                    'relative isolate block w-[78%] overflow-hidden rounded-2xl border bg-card outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring',
                                    index % 2 === 0 ? 'mr-auto' : 'ml-auto',
                                    isCurrent
                                      ? 'border-primary ring-2 ring-primary/40'
                                      : 'border-border hover:border-foreground/30',
                                  )}
                                >
                                  {/* Tranh giữ trọn tỉ lệ 3:2 phía trên, chữ nằm dưới chứ không đè lên tranh */}
                                  <span className="relative block aspect-[3/2] overflow-hidden">
                                    {/* Phóng nhẹ để cắt mép nhạt của tranh, mép tan vào màu giấy thay vì thành khung sáng */}
                                    <Illustration
                                      asset={s.cover ?? FALLBACK_SCENE_COVER}
                                      sizes="(min-width: 640px) 384px, 78vw"
                                      className="absolute inset-0 size-full scale-110 object-cover dark:brightness-[0.88]"
                                    />
                                    <span className="absolute left-3 top-3 inline-flex items-center gap-2 rounded-full border border-border bg-card/85 py-1 pl-3 pr-1.5 backdrop-blur-sm">
                                      <span className="text-sm font-semibold text-foreground">
                                        Bài {s.number}
                                      </span>
                                      <span className="sr-only">
                                        {isCompleted
                                          ? ', Đã học'
                                          : completionState === 'awaiting-checkpoint'
                                            ? ', Chờ chốt bài'
                                            : isCurrent
                                              ? `, Đang học, ${learned}/${s.vocabCount} từ`
                                              : ', Chưa học'}
                                      </span>
                                      {completionState === 'awaiting-checkpoint' ? (
                                        <span
                                          aria-hidden="true"
                                          className="whitespace-nowrap rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-primary"
                                        >
                                          Chờ chốt
                                        </span>
                                      ) : (
                                        <span
                                          aria-hidden="true"
                                          className={cn(
                                            'flex size-5 items-center justify-center rounded-full',
                                            isCompleted && 'bg-success text-success-foreground',
                                            !isCompleted &&
                                              isCurrent &&
                                              'bg-primary text-primary-foreground',
                                            !isCompleted &&
                                              !isCurrent &&
                                              'border-2 border-muted-foreground/60',
                                          )}
                                        >
                                          {isCompleted && <Check className="size-3 stroke-[3]" />}
                                          {!isCompleted && isCurrent && (
                                            <Play className="size-2.5 fill-current" />
                                          )}
                                        </span>
                                      )}
                                    </span>
                                  </span>
                                  {/* Mép giấy xé chỉ chạm chân tranh */}
                                  <span className="paper-tear-above block bg-card px-4 pb-3 pt-2 [--tear-paper:var(--card)]">
                                    {s.jpTitle && (
                                      <span className="jp block font-medium text-foreground">
                                        <Furigana
                                          text={formatOptionalBrackets(s.jpTitle)}
                                          zoomable={false}
                                        />
                                      </span>
                                    )}
                                    <span
                                      className={cn(
                                        'block text-sm',
                                        s.jpTitle
                                          ? 'text-muted-foreground'
                                          : 'font-semibold text-foreground',
                                      )}
                                    >
                                      {s.title.vi}
                                    </span>
                                  </span>
                                </Link>
                                {i < groupLessons.length - 1 && (
                                  <RoadLine
                                    d={`M ${centerX(index)} 0 C ${centerX(index)} 20 ${centerX(index + 1)} 20 ${centerX(index + 1)} 40`}
                                    height={40}
                                    learned={isCompleted}
                                    className="h-10"
                                  />
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
            {!searching && nextGroup && (
              <button
                type="button"
                onClick={() => {
                  showGroup(nextGroup.min);
                  roadRef.current?.focus({ preventScroll: true });
                  roadRef.current?.scrollIntoView({ block: 'start' });
                }}
                className={cn(
                  buttonVariants({ variant: 'outline' }),
                  'mt-6 h-auto min-h-12 w-full justify-between px-4',
                )}
              >
                Chặng sau: {nextGroup.level} · Bài {nextGroup.range}
                <ArrowRight aria-hidden="true" />
              </button>
            )}
          </TabsPanel>
        </Tabs>
      </main>

      <main className="mx-auto hidden w-full max-w-[1200px] px-6 pb-12 pt-6 md:block lg:px-8">
        <BookSpread leftWidth="wide" sticky="right" left={wideLeft} right={widePreview} />
      </main>
    </>
  );
}

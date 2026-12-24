'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, Check, ChevronRight, SlidersHorizontal, X } from 'lucide-react';
import { db } from '@/lib/db';
import { loadLessonData } from '@/lib/lessons';
import { buildTargetLabels, lessonFromTargetId } from '@/lib/review-queue';
import { studyHref } from '@/lib/lesson-links';
import { useJapaneseVoice, useQuestionPool } from '@/lib/use-question-pool';
import { DEFAULT_SETTINGS, getSettingsSnapshot, subscribeSettings } from '@/lib/settings';
import { clearNewSessionRequest, loadPracticeDraft, PRACTICE_DRAFT_VERSION, savePracticeDraft } from '@/lib/practice-draft';
import { selectWeakQuestions, summarizeWeakPoints } from '@/lib/weak-points';
import { containsJapanese } from '@/lib/japanese';
import { useDueClock } from '@/lib/use-due-clock';
import { Furigana } from '@/components/Furigana';
import { MatchingMistakes } from '@/components/practice/MatchingFeedback';
import { ReplaceDraftDialog, type PendingReplace } from '@/components/practice/ReplaceDraftDialog';
import { parsePairAnswer } from '@/lib/matching-feedback';
import { BackLink, Chip } from '@/components/PaperKit';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { dayLabel, MixUpDetail, MixUpList, useMixUpLib } from '@/components/review/MixUps';
import { TARGET_TYPE_LABEL } from '@/components/review/TargetTypeBadge';
import { cn } from '@/lib/utils';
import type { QuestionItem, TargetType } from '@/types';

const ROOT = '/on-tap/diem-yeu';
const TYPES: TargetType[] = ['vocab', 'grammar', 'kanji', 'particle', 'listening'];
type StudyInfo = { href: string; example?: { jp: string; vi: string } };

function lastFailureLabel(value: string | undefined, now: Date): string {
  if (!value) return 'Chưa có ngày ghi nhận';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Chưa có ngày ghi nhận';
  return `Sai ${dayLabel(date, now)}`;
}

function AnswerText({ text, className }: { text: string; className?: string }) {
  return containsJapanese(text)
    ? <Furigana text={text} zoomable={false} className={cn('text-lg', className)} />
    : <span className={cn('break-words text-lg', className)}>{text}</span>;
}

export function WeakPointsContent() {
  const router = useRouter();
  const params = useSearchParams();
  const selectedId = params.get('item');
  const pairId = selectedId ? null : params.get('pair');
  const openId = selectedId ?? pairId;
  const improvedTab = params.get('status') === 'improved';
  const filter = TYPES.includes(params.get('type') as TargetType) ? params.get('type') as TargetType : 'all';
  const now = useDueClock();
  const { learnedThroughLesson } = useSyncExternalStore(subscribeSettings, getSettingsSnapshot, () => DEFAULT_SETTINGS);
  const [attempt, setAttempt] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const [allPairsShown, setAllPairsShown] = useState(false);
  const [pendingReplace, setPendingReplace] = useState<PendingReplace | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listScroll = useRef(0);
  const priorId = useRef<string | null>(null);
  const data = useLiveQuery(async () => {
    try {
      const [items, history] = await Promise.all([db.reviewItems.toArray(), db.answerHistory.toArray()]);
      return { items, history, error: null };
    } catch {
      return { items: [], history: [], error: 'Không đọc được dữ liệu học trên máy.' };
    }
  }, [attempt]);
  const points = useMemo(() => summarizeWeakPoints(data?.items ?? [], data?.history ?? [], now), [data, now]);
  const maxLesson = Math.max(learnedThroughLesson, 1, ...(data?.items ?? []).map((item) => item.lesson));
  const lessons = useMemo(() => {
    if (points.some((point) => point.item.lesson === 0)) return Array.from({ length: maxLesson }, (_, i) => i + 1);
    return [...new Set(points.map((point) => point.item.lesson || lessonFromTargetId(point.item.targetId)))].filter((n) => n > 0 && n <= maxLesson);
  }, [points, maxLesson]);
  const hasHistory = !!data && data.history.length > 0;
  const mixUpLib = useMixUpLib(hasHistory, attempt);
  const pairs = useMemo(() => mixUpLib && mixUpLib !== 'failed' ? mixUpLib.summarizeMixUps(data?.history ?? []) : [], [mixUpLib, data]);
  const pair = pairs.find((entry) => entry.id === pairId);
  // Câu luyện của một cặp nằm rải ở mọi bài đã học; sinh cả kho mất cả giây trên điện thoại nên chỉ làm khi mở cặp.
  const poolLessons = useMemo(() => pair?.canPractice ? Array.from({ length: maxLesson }, (_, i) => i + 1) : lessons, [pair?.canPractice, maxLesson, lessons]);
  const pool = useQuestionPool(poolLessons);
  const hasVoice = useJapaneseVoice();
  const audioKeys = useMemo(() => new Set(hasVoice ? ['tts'] : []), [hasVoice]);
  const labels = useMemo(() => buildTargetLabels(pool.questions), [pool.questions]);
  const [study, setStudy] = useState<{ key: string; info: Map<string, StudyInfo>; error: boolean }>({ key: '', info: new Map(), error: false });
  const lessonKey = lessons.join(',');
  useEffect(() => {
    let active = true;
    const numbers = lessonKey ? lessonKey.split(',').map(Number) : [];
    Promise.all(numbers.map(loadLessonData)).then((all) => {
      if (!active) return;
      const info = new Map<string, StudyInfo>();
      for (const { lesson, vocab } of all) {
        const prefix = String(lesson.number).padStart(2, '0');
        vocab.forEach((word, index) => info.set(`vocab-${prefix}-${String(index + 1).padStart(2, '0')}`, {
          href: `/hoc/${lesson.number}#vocab-${word.id}`,
          example: word.example ? { jp: word.example.jp, vi: word.example.translation.vi } : undefined,
        }));
        lesson.grammar.forEach((grammar, index) => info.set(`grammar-${prefix}-${String(index + 1).padStart(2, '0')}`, {
          href: `/hoc/${lesson.number}/ngu-phap/${grammar.id}`,
        }));
      }
      setStudy({ key: lessonKey, info, error: false });
    }).catch(() => { if (active) setStudy({ key: lessonKey, info: new Map(), error: true }); });
    return () => { active = false; };
  }, [lessonKey, attempt]);

  useLayoutEffect(() => {
    if (priorId.current === openId) return;
    const container = document.getElementById('app-scroll-container');
    if (openId) {
      listScroll.current = container?.scrollTop ?? 0;
      container?.scrollTo({ top: 0, behavior: 'instant' });
      headingRef.current?.focus({ preventScroll: true });
    } else {
      container?.scrollTo({ top: listScroll.current, behavior: 'instant' });
      document.getElementById(`weak-${priorId.current}`)?.focus({ preventScroll: true });
    }
    priorId.current = openId;
  }, [openId]);

  const queryHref = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(updates)) { if (value === null) next.delete(key); else next.set(key, value); }
    return next.size ? `${ROOT}?${next}` : ROOT;
  };
  const selected = points.find((point) => point.item.targetId === selectedId);
  const filtered = points.filter((point) => filter === 'all' || point.item.targetType === filter);
  const visible = filtered.filter((point) => point.improved === improvedTab);
  const listedPairs = filter === 'all' ? pairs : [];
  const visiblePairs = listedPairs.filter((entry) => entry.improved === improvedTab);
  const poolReady = !pool.loading && !pool.error;
  const pairQuestions = useMemo(() => mixUpLib && mixUpLib !== 'failed' && pair && poolReady
    ? mixUpLib.selectMixUpQuestions(pool.questions, pair.id, data?.history ?? [], maxLesson) : [], [mixUpLib, pair, poolReady, pool.questions, data, maxLesson]);
  const practiceQuestions = pairId ? pairQuestions : selectWeakQuestions(pool.questions,
    selectedId ? (selected ? [selected.item.targetId] : []) : visible.map((point) => point.item.targetId), maxLesson, audioKeys);
  // Câu luyện cặp không có phần nghe nên không cần chờ dò giọng đọc.
  const ready = !!data && !data.error && poolReady && (!!pairId || hasVoice !== null);

  const startPractice = (questions: QuestionItem[], savedAt: number) => {
    if (starting || questions.length === 0) return;
    setStarting(true);
    setStartError(null);
    const sessionId = crypto.randomUUID();
    const saved = savePracticeDraft({
      version: PRACTICE_DRAFT_VERSION, sessionId, questions, currentIndex: 0, results: [], elapsedSec: 0, savedAt,
      config: {
        mode: 'lesson', source: 'weak-points', lessons: [...new Set(questions.map((q) => q.lesson))],
        maxLearnedLesson: maxLesson, selectedTypes: [...new Set(questions.map((q) => q.type))], questionCount: questions.length,
      },
    });
    if (!saved) { setStarting(false); setStartError('Không lưu được phiên. Hãy thử lại.'); return; }
    clearNewSessionRequest();
    router.push(`/luyen-tap/phien?resume=${encodeURIComponent(sessionId)}`);
  };
  const requestPractice = (savedAt: number) => {
    if (loadPracticeDraft()) {
      const questions = practiceQuestions;
      setPendingReplace({ action: 'Bắt đầu luyện điểm yếu', confirm: () => startPractice(questions, Date.now()) });
    } else startPractice(practiceQuestions, savedAt);
  };
  const retry = () => { setAttempt((n) => n + 1); pool.retry(); };
  const listHref = queryHref({ item: null, pair: null });
  const notFound = <div className="py-10"><h1 className="font-serif text-2xl font-semibold">Không tìm thấy mục này</h1><Link href={listHref} className="mt-4 inline-flex min-h-11 items-center text-primary">Về Điểm yếu</Link></div>;
  const label = selected ? labels.get(selected.item.targetId) : undefined;
  const mistake = selected?.latestMistake;
  // Câu ghép cặp lưu đáp án đúng dạng "từ ↔ nghĩa"; dữ liệu cũ cùng khuôn nên hiển thị được như dữ liệu mới.
  const matchedPair = mistake?.answer.includes(" ↔ ") ? parsePairAnswer(mistake.answer) : null;
  const info = selected && study.key === lessonKey ? study.info.get(selected.item.targetId) : undefined;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-28 pt-3 sm:px-6 lg:px-8">
      <BackLink href={openId ? listHref : '/on-tap'} label={openId ? 'Điểm yếu' : 'Ôn tập'} />
      {data?.error ? (
        <div role="alert" className="space-y-4 py-8"><p>{data.error}</p><Button variant="outline" onClick={retry}>Thử lại</Button></div>
      ) : !data || (hasHistory && !selectedId && !mixUpLib) ? (
        <div aria-busy="true" className="space-y-6"><Skeleton className="h-10 w-48" /><Skeleton className="h-48 w-full" /></div>
      ) : selectedId ? selected ? (
        <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-16">
          <header className="min-w-0 lg:sticky lg:top-16 lg:self-start">
            <p className="mb-5 text-sm text-muted-foreground">{TARGET_TYPE_LABEL[selected.item.targetType]}{selected.item.lesson > 0 ? ` · Bài ${selected.item.lesson}` : ''}</p>
            <h1 ref={headingRef} tabIndex={-1} className="outline-none"><Furigana text={label?.jp ?? mistake?.prompt ?? selected.item.targetId} className="jp-display text-[2.75rem] font-bold leading-relaxed" /></h1>
            {selected.improved && <p className="mt-4 flex items-center gap-2 text-sm text-success"><Check className="size-4" aria-hidden="true" />Đã cải thiện · 2 ngày trả lời đúng</p>}
          </header>
          <div className="min-w-0 space-y-7">
            {mistake ? <section aria-labelledby="weak-answer-heading" className="space-y-5">
              <h2 id="weak-answer-heading" className="text-sm font-medium text-muted-foreground">Lần sai gần nhất · {new Date(mistake.occurredAt).toLocaleDateString('vi-VN')}</h2>
              {mistake.context && <p className="text-sm text-muted-foreground">{mistake.context}</p>}
              {mistake.prompt !== label?.jp && <AnswerText text={mistake.prompt} />}
              {matchedPair ? <MatchingMistakes pairs={[matchedPair]} userAnswer={mistake.userAnswer} /> : <>
              <div><p className="mb-1 text-sm text-muted-foreground">Bạn đã chọn</p><div className="flex items-start gap-3"><X className="mt-1 size-5 shrink-0 text-destructive" aria-hidden="true" /><AnswerText text={mistake.userAnswer?.trim() || 'Chưa trả lời'} /></div></div>
              <div><p className="mb-1 text-sm text-muted-foreground">Đáp án đúng</p><div className="flex items-start gap-3"><Check className="mt-1 size-5 shrink-0 text-success" aria-hidden="true" /><AnswerText text={mistake.answer} className="font-semibold" /></div></div>
              </>}
            </section> : <p className="py-4 text-sm text-muted-foreground">Chưa có chi tiết câu trả lời cũ.</p>}
            {(mistake?.explanationVi || mistake?.explanationJp || info?.example) && <section aria-labelledby="weak-explanation-heading" className="space-y-3 border-t border-border pt-6">
              <h2 id="weak-explanation-heading" className="text-sm font-medium text-muted-foreground">{mistake?.explanationVi || mistake?.explanationJp ? 'Giải thích' : 'Ví dụ'}</h2>
              {(mistake?.explanationJp ?? info?.example?.jp) && <Furigana text={mistake?.explanationJp ?? info!.example!.jp} className="jp-display text-2xl leading-loose" />}
              {(mistake?.explanationVi ?? info?.example?.vi) && <p className="leading-7 text-muted-foreground">{mistake?.explanationVi ?? info?.example?.vi}</p>}
            </section>}
            <Link href={info?.href ?? studyHref(selected.item.targetId, selected.item.lesson, new Map())} className="inline-flex min-h-11 items-center gap-1 rounded-lg text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring">Xem bài học <ChevronRight className="size-4" aria-hidden="true" /></Link>
            <details className="text-sm text-muted-foreground"><summary className="min-h-11 cursor-pointer py-3 outline-none focus-visible:ring-3 focus-visible:ring-ring">Cách ghi nhận</summary><p className="leading-6">Đã cải thiện khi trả lời đúng, không dùng gợi ý, trên hai ngày khác nhau sau lần sai cuối. Sai lại sẽ trở về Cần luyện. Lịch sử câu trả lời được lưu trên máy và có trong bản sao lưu; chưa đồng bộ tài khoản.</p></details>
          </div>
        </div>
      ) : notFound : pairId ? mixUpLib === 'failed' ? (
        <div role="alert" className="space-y-4 py-8"><p>Không tải được nội dung này.</p><Button variant="outline" onClick={retry}>Thử lại</Button></div>
      ) : pair && mixUpLib ? <MixUpDetail key={`${pair.id}-${attempt}`} pair={pair} lib={mixUpLib} maxLesson={maxLesson} headingRef={headingRef} /> : notFound : (
        <div className="mx-auto max-w-3xl">
          <h1 ref={headingRef} tabIndex={-1} className="mb-7 font-serif text-3xl font-semibold tracking-tight outline-none">Điểm yếu</h1>
          <div role="group" aria-label="Trạng thái điểm yếu" className="flex gap-1 rounded-xl bg-secondary p-1">
            {[false, true].map((improved) => <Button key={String(improved)} variant="ghost" aria-pressed={improvedTab === improved}
              onClick={() => router.replace(queryHref({ status: improved ? 'improved' : null }), { scroll: false })}
              className={cn('min-h-11 min-w-0 flex-1 px-2 text-sm sm:text-base', improvedTab === improved && 'bg-card font-semibold text-primary shadow-sm hover:bg-card')}>
              {improved ? 'Đã cải thiện' : 'Cần luyện'} <span className="ml-1 tabular-nums">{[...filtered, ...listedPairs].filter((entry) => entry.improved === improved).length}</span>
            </Button>)}
          </div>
          {visiblePairs.length > 0 && <MixUpList pairs={visiblePairs} now={now} hrefFor={(id) => queryHref({ pair: id })} showAll={allPairsShown} onShowAll={() => setAllPairsShown(true)} />}
          <div className="mt-4 flex min-h-14 items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{filter === 'all' ? 'Gần đây' : TARGET_TYPE_LABEL[filter]}</p><Button variant="ghost" className="min-h-11" onClick={() => setFilterOpen(true)}><SlidersHorizontal className="size-4" aria-hidden="true" />Lọc</Button></div>
          {visible.length === 0 ? visiblePairs.length === 0 && <p className="py-12 text-center text-muted-foreground">{points.length === 0 ? 'Chưa ghi nhận điểm yếu' : improvedTab ? 'Chưa có mục đã cải thiện' : filter === 'all' && filtered.length > 0 ? 'Đã cải thiện các mục đã ghi nhận' : 'Chưa có mục cần luyện'}</p> : (
            <ul className="divide-y divide-border border-y border-border">
              {visible.map((point) => {
                const itemLabel = labels.get(point.item.targetId);
                return <li key={point.item.targetId}><Link id={`weak-${point.item.targetId}`} href={queryHref({ item: point.item.targetId })} scroll={false}
                  className="group flex min-h-28 items-center gap-4 rounded-lg py-5 outline-none transition-colors hover:bg-secondary/40 focus-visible:ring-3 focus-visible:ring-ring">
                  <div className="min-w-0 flex-1 md:grid md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-6">
                    <div className="min-w-0"><Furigana text={itemLabel?.jp ?? point.latestMistake?.prompt ?? point.item.targetId} className="jp-display text-[1.75rem] font-semibold" />{itemLabel?.vi && <p className="mt-1 break-words text-base">{itemLabel.vi}</p>}</div>
                    <p className="mt-2 text-sm text-muted-foreground md:mt-0">{point.item.lesson > 0 ? `Bài ${point.item.lesson} · ` : ''}{point.improved ? 'Đúng trên 2 ngày' : lastFailureLabel(point.lastFailedAt, now)}</p>
                  </div><ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link></li>;
              })}
            </ul>
          )}
          <p className="mt-6 text-xs leading-5 text-muted-foreground">Chi tiết trả lời lưu trên máy · Có trong bản sao lưu</p>
        </div>
      )}
      {(pool.error || study.error) && <div role="alert" className="mt-6 flex flex-wrap items-center gap-3 text-sm"><p>Không tải được nội dung bài học.</p><Button variant="outline" onClick={retry}>Thử lại</Button></div>}
      {startError && <p role="alert" className="mt-4 text-sm text-destructive">{startError}</p>}
      {data && !data.error && (selected || (pair?.canPractice && !(ready && pairQuestions.length === 0)) || (!openId && visible.length > 0)) && <div className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 border-t border-border bg-paper px-4 py-3 md:bottom-0 md:left-20 lg:left-60">
        <div className="mx-auto max-w-xl"><Button size="quiz" className="w-full font-semibold" disabled={!ready || practiceQuestions.length === 0 || starting} onClick={() => requestPractice(Date.now())}>
          {starting ? 'Đang mở phiên…' : !ready ? 'Đang chuẩn bị…' : selected ? 'Luyện mục này' : `Luyện ${practiceQuestions.length} ${pairId ? 'câu' : 'mục'}`}<ArrowRight aria-hidden="true" />
        </Button>{ready && practiceQuestions.length === 0 && <p className="mt-2 text-center text-xs text-muted-foreground">Chưa có câu phù hợp với phạm vi đã học và audio trên máy.</p>}</div>
      </div>}
      <Dialog open={filterOpen} onOpenChange={setFilterOpen}><DialogContent><DialogHeader><DialogTitle>Lọc điểm yếu</DialogTitle><DialogDescription>Chọn loại nội dung.</DialogDescription></DialogHeader><div className="flex flex-wrap gap-2">
        {(['all', ...TYPES] as const).map((type) => <Chip key={type} pressed={filter === type} onClick={() => { router.replace(queryHref({ type: type === 'all' ? null : type }), { scroll: false }); setFilterOpen(false); }}>{type === 'all' ? 'Tất cả' : TARGET_TYPE_LABEL[type]}</Chip>)}
      </div></DialogContent></Dialog>
      <ReplaceDraftDialog pending={pendingReplace} onClose={() => setPendingReplace(null)} />
    </main>
  );
}

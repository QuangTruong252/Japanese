'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertCircle, ArrowRight, CheckCircle2 } from 'lucide-react';
import { Furigana } from '@/components/Furigana';
import { buttonVariants } from '@/components/ui/button';
import { useRoadmap } from '@/components/roadmap/Provider';
import { useRoadmapEnv } from '@/components/roadmap/Root';
import { BlockSkeleton, TopBar } from '@/components/roadmap/main/shared';
import { db } from '@/lib/db';
import { ROUTES, formatDM, formatDay, noBreak } from '@/lib/roadmap-main';
import { dayInZone } from '@/lib/roadmap-integration';
import { hasJapaneseVoice } from '@/lib/tts';
import { cn } from '@/lib/utils';
import { buildTasks, buildTest, scoreTest, todayPlan, verifyCount, week0Window, type Rating, type Week0Result } from '@/lib/week0';
import { foreignDraft, loadPool, ownDraft, resumeHref, startPractice } from '@/lib/week0-launch';
import { emptyWeek0, updateWeek0, writeWeek0, type Week0State } from '@/lib/week0-storage';
import { WEEK0_LAST_LESSON } from '@/lib/week0-core';
import type { Day } from '@/lib/roadmap-contract';
import { Week0Sweep } from './Week0Sweep';
import { Week0Tasks } from './Week0Tasks';
import { CORE, WEEK0_LESSONS, grammarLabel, useWeek0, useWeek0Data, useWeek0Done, wordOf, type Week0Data } from './use-week0';

const shell = 'mx-auto w-full max-w-5xl px-4 pb-8 sm:px-6 lg:px-8';
const cta = cn(buttonVariants({ size: 'quiz' }), 'w-full');
const secondary = cn(buttonVariants({ variant: 'outline', size: 'quiz' }), 'w-full');

function Title({ children, meta }: { children: string; meta?: string }) {
  return (
    <header className="pt-2">
      <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{children}</h1>
      {meta && <p className="mt-1 text-sm text-muted-foreground tabular-nums">{meta}</p>}
    </header>
  );
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="divide-y divide-border rounded-2xl border border-border bg-card">
      {rows.map(([k, v]) => (
        <div key={k} className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-4 py-2">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** /lo-trinh/tuan-0: quét từ cốt lõi → bài kiểm tra → kết quả và việc ôn theo kết quả. Chỉ dùng dữ liệu thật. */
export function Week0Route() {
  const env = useRoadmapEnv();
  const { plan, today } = env;
  const rm = useRoadmap(today);
  const state = useWeek0();
  const { data, failed, retry } = useWeek0Data();
  const router = useRouter();
  const [sweeping, setSweeping] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const testId = state.test?.sessionId ?? null;
  const testSaved = useLiveQuery(() => (testId ? db.practiceSessions.get(testId) : undefined), [testId]);

  // Phiên kiểm tra đã lưu thì chấm theo từng câu trong lịch sử trả lời của đúng phiên đó, một lần.
  useEffect(() => {
    const test = state.test;
    if (!test || state.result || !testSaved) return;
    void db.answerHistory.where('sessionId').equals(test.sessionId).toArray().then(rows => {
      const answers = rows.map(r => ({ questionId: r.questionId, targetId: r.targetId, lesson: r.lesson, isCorrect: r.isCorrect }));
      // Phiên đã tạo chỉ chấm trên các từ đã quét, kể cả khi danh sách cốt lõi thay đổi.
      const core = Object.keys(state.ratings).sort().map(targetId => ({ targetId }));
      const result = scoreTest({
        core, ratings: state.ratings, groups: test.groups, answers, sessionId: test.sessionId, completedAt: testSaved.createdAt,
      });
      const tasks = buildTasks(result, answers, test.groups);
      updateWeek0(s => (s.test?.sessionId === test.sessionId && !s.result ? { ...s, result, tasks, launches: {}, manual: {}, vocabDone: {} } : s));
    });
  }, [state.test, state.result, state.ratings, testSaved]);

  const rated = CORE.filter(w => state.ratings[w.targetId]).length;
  const current = CORE.find(w => !state.ratings[w.targetId]);
  const rate = useCallback((r: Rating) => {
    if (current) updateWeek0(s => ({ ...s, ratings: { ...s.ratings, [current.targetId]: r } }));
  }, [current]);
  const idx = current ? CORE.indexOf(current) : CORE.length;
  const prev = idx > 0 ? CORE[idx - 1] : undefined;
  const back = useCallback(() => {
    if (prev) updateWeek0(s => { const ratings = { ...s.ratings }; delete ratings[prev.targetId]; return { ...s, ratings }; });
  }, [prev]);

  async function startTest(replace: boolean) {
    if (busy) return;
    if (!replace && foreignDraft(testId ?? undefined)) { setConflict(true); return; }
    setConflict(false);
    setError(null);
    setBusy(true);
    try {
      const [pool, voice] = await Promise.all([loadPool(WEEK0_LESSONS), hasJapaneseVoice()]);
      const ratings = Object.fromEntries(CORE.map(w => [w.targetId, state.ratings[w.targetId]]));
      const { questions, groups } = buildTest({ pool, ratings, hasVoice: voice });
      const sessionId = crypto.randomUUID();
      if (!startPractice({ sessionId, questions, source: 'tuan-0-test' }) ||
        !updateWeek0(s => ({ ...s, ratings, test: { sessionId, groups, lastLesson: WEEK0_LAST_LESSON }, result: null, tasks: [], launches: {}, manual: {}, vocabDone: {} }))) throw new Error('storage');
      router.push(resumeHref());
    } catch {
      setError('Chưa mở được bài kiểm tra. Thử lại.');
      setBusy(false);
    }
  }

  const top = <TopBar href={ROUTES.map} label="Lộ trình" />;
  if (env.preview) {
    return (
      <div className={shell}>
        {top}
        <p role="status" className="mt-4 rounded-xl border border-border bg-card px-4 py-3">Bài kiểm tra bài 1–14 dùng dữ liệu học thật, không có trong bản thử.</p>
      </div>
    );
  }
  if (failed) {
    return (
      <div className={shell}>
        {top}
        <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm">
          <span>Không tải được dữ liệu bài 1–14.</span>
          <button type="button" onClick={retry} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>Tải lại</button>
        </div>
      </div>
    );
  }
  if (!data || rm.status === 'loading') return <div className={shell}>{top}<BlockSkeleton /></div>;

  const enrollment = rm.status === 'empty' || rm.status === 'ready' ? rm.enrollment : null;
  const start = enrollment?.start ?? plan.start;
  const notices = (
    <>
      {conflict && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border border-border bg-card px-4 py-3 text-sm">
          <span className="min-w-0 flex-1">Bạn đang có một phiên luyện dở.</span>
          <span className="flex gap-2">
            <button type="button" onClick={() => setConflict(false)} className={cn(buttonVariants({ variant: 'ghost' }), 'min-h-11 px-4')}>Hủy</button>
            <button type="button" onClick={() => void startTest(true)} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>
              Bỏ phiên dở
            </button>
          </span>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">✕ {error}</p>}
    </>
  );

  if (state.result) {
    return (
      <div className={shell}>
        {top}
        <Result
          state={state} result={state.result} data={data} today={today} start={start} enrolled={!!enrollment} zone={plan.zone}
          onRedo={() => { writeWeek0(emptyWeek0()); setSweeping(false); }}
        />
      </div>
    );
  }

  if (state.test) {
    const resumable = ownDraft(state.test.sessionId);
    return (
      <div className={shell}>
        {top}
        <div className="mx-auto max-w-xl space-y-6">
          <Title meta={testSaved ? 'Đang chấm' : undefined}>{'Kiểm tra bài 1–' + (state.test.lastLesson ?? 12)}</Title>
          {testSaved ? <BlockSkeleton rows={1} /> : (
            <div className="space-y-2">
              {resumable
                ? <Link href={resumeHref()} className={cta}>Tiếp tục bài kiểm tra<ArrowRight aria-hidden="true" /></Link>
                : current
                  ? <button type="button" onClick={() => updateWeek0(s => ({ ...s, test: null }))} className={cta}>Quét tiếp để kiểm tra bài 1–14</button>
                  : <button type="button" disabled={busy} onClick={() => void startTest(false)} className={cta}>{busy ? 'Đang mở' : 'Làm lại bài kiểm tra'}</button>}
              {notices}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (current && (sweeping || rated > 0)) {
    const word = wordOf(data, current.targetId);
    return (
      <div className={shell}>
        {top}
        {word
          ? <Week0Sweep word={word} lesson={current.lesson} index={idx} total={CORE.length} onRate={rate} onBack={prev ? back : null} />
          : <p role="alert" className="mt-4 text-sm text-destructive">✕ Thiếu dữ liệu từ {current.targetId}.</p>}
      </div>
    );
  }

  const countRow = (n: number, empty: string) => (n > 0 ? noBreak(n + ' câu') : empty);
  const fixedRows: [string, string][] = [
    ['Ngữ pháp', countRow(data.counts.grammar, 'Chưa có câu')],
    ['Nghe', countRow(data.counts.listening, data.hasVoice ? 'Chưa có câu' : 'Chưa có giọng tiếng Nhật')],
    ['Đọc kanji', countRow(data.counts.reading, 'Chưa có câu')],
  ];
  const count = (r: Rating) => CORE.filter(w => state.ratings[w.targetId] === r).length;
  if (!current) {
    const know = count('know');
    return (
      <div className={shell}>
        {top}
        <div className="mx-auto max-w-xl space-y-6">
          <Title meta={noBreak('Đã quét ' + CORE.length + ' từ')}>Kiểm tra bài 1–14</Title>
          <Rows rows={[
            ['Biết', String(know)], ['Không chắc', String(count('unsure'))], ['Không biết', String(count('unknown'))],
            ['Kiểm chứng', noBreak(verifyCount(know) + ' từ')], ...fixedRows,
          ]} />
          <div className="space-y-2">
            <button type="button" disabled={busy} onClick={() => void startTest(false)} className={cta}>
              {busy ? 'Đang mở' : 'Làm bài kiểm tra'}{!busy && <ArrowRight aria-hidden="true" />}
            </button>
            <button type="button" onClick={() => updateWeek0(s => ({ ...s, ratings: {} }))} className={secondary}>Quét lại</button>
            {notices}
          </div>
        </div>
      </div>
    );
  }

  const win = week0Window(start);
  return (
    <div className={shell}>
      {top}
      <div className="mx-auto max-w-xl space-y-6">
        <Title meta={noBreak('Ôn theo kết quả: ' + formatDM(win.from) + ' – ' + formatDM(win.to))}>Kiểm tra bài 1–14</Title>
        <Rows rows={[
          ['Quét từ cốt lõi', noBreak(CORE.length + ' từ')], ['Kiểm chứng', 'Khoảng 20% từ đã biết'],
          ...fixedRows, ['Thời gian', 'Khoảng 35 phút'],
        ]} />
        <button type="button" onClick={() => setSweeping(true)} className={cta}>Bắt đầu<ArrowRight aria-hidden="true" /></button>
      </div>
    </div>
  );
}

function Result({ state, result, data, today, start, enrolled, zone, onRedo }: {
  state: Week0State; result: Week0Result; data: Week0Data; today: Day; start: Day; enrolled: boolean; zone: string; onRedo: () => void;
}) {
  const done = useWeek0Done(state, zone);
  const [confirm, setConfirm] = useState(false);
  const { vocab, grammar, listening, reading } = result;
  const tally = (t: { correct: number; total: number } | null) => (t ? noBreak(t.correct + '/' + t.total + ' · tham khảo') : 'Chưa đánh giá');
  const byLesson = WEEK0_LESSONS
    .map(lesson => ({ lesson, words: result.weakWords.filter(t => Number(t.slice(6, 8)) === lesson) }))
    .filter(g => g.words.length);
  const testedOn = dayInZone(new Date(result.completedAt), zone);
  const plan = done ? todayPlan({ tasks: state.tasks, doneOn: done, today, start, testedOn }) : null;
  const win = week0Window(start);
  const ok = result.verdict === 'ok';

  return (
    <div className="mx-auto max-w-xl space-y-8">
      <div className="space-y-4">
        <Title meta={noBreak('Làm ngày ' + formatDay(testedOn))}>{'Kết quả bài 1–' + (state.test?.lastLesson ?? 12)}</Title>
        <p className={cn('flex items-center gap-1.5 font-medium', ok ? 'text-success' : 'text-foreground')}>
          {ok ? <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" /> : <AlertCircle className="size-5 shrink-0 text-warning" aria-hidden="true" />}
          {ok ? 'Phần cốt lõi đã chắc' : 'Nên ôn theo kết quả'}
        </p>
        <Rows rows={[
          ['Từ cốt lõi', noBreak('khoảng ' + vocab.estimated + '/' + vocab.core)],
          ['Tự nhận biết', noBreak(vocab.know + ' từ')],
          ['Kiểm chứng đúng', vocab.checked ? noBreak(vocab.checkedCorrect + '/' + vocab.checked) : 'Chưa đánh giá'],
          ['Ngữ pháp', noBreak(grammar.correct + '/' + grammar.total + ' câu')],
          ['Nghe', tally(listening)],
          ['Đọc kanji', tally(reading)],
        ]} />
      </div>

      {(byLesson.length > 0 || grammar.weak.length > 0) && (
        <section aria-labelledby="w0-weak" className="space-y-3">
          <h2 id="w0-weak" className="text-lg font-semibold text-foreground">
            Cần ôn <span className="tabular-nums text-muted-foreground">{noBreak(result.weakWords.length + ' từ · ' + grammar.weak.length + ' mẫu')}</span>
          </h2>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {byLesson.map(g => (
              <li key={g.lesson} className="flex flex-wrap gap-x-3 gap-y-1 px-4 py-3">
                <span className="w-14 shrink-0 text-sm text-muted-foreground">{'Bài ' + g.lesson}</span>
                <span className="flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-1">
                  {g.words.map(t => wordOf(data, t)).filter(w => !!w).map(w => (
                    <Furigana key={w!.id} text={w!.word} zoomable={false} />
                  ))}
                </span>
              </li>
            ))}
            {grammar.weak.map(g => (
              <li key={g.lesson + g.targetId} className="flex flex-wrap gap-x-3 gap-y-1 px-4 py-3">
                <span className="w-14 shrink-0 text-sm text-muted-foreground">{'Bài ' + g.lesson}</span>
                <span className="min-w-0 flex-1"><Furigana text={grammarLabel(data, g.targetId)} zoomable={false} /></span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="w0-plan" className="space-y-3">
        <h2 id="w0-plan" className="text-lg font-semibold text-foreground">
          Ôn theo kết quả <span className="tabular-nums text-muted-foreground">{noBreak(formatDM(win.from) + ' – ' + formatDM(win.to))}</span>
        </h2>
        {state.tasks.length === 0 ? (
          <p className="text-muted-foreground">Không có việc cần ôn</p>
        ) : !done || !plan ? <BlockSkeleton rows={2} /> : plan.status === 'active' ? (
          <>
            <p className="text-sm text-muted-foreground tabular-nums">{noBreak('Ngày ' + plan.day + '/' + plan.days + ' · còn ' + plan.left + ' việc')}</p>
            <Week0Tasks tasks={plan.tasks} done={done} today={today} />
          </>
        ) : (
          <>
            {plan.status === 'upcoming' && <p className="text-sm text-muted-foreground">{noBreak('Bắt đầu ' + formatDay(plan.from))}</p>}
            <Week0Tasks tasks={state.tasks} done={done} today={today} />
          </>
        )}
      </section>

      <div className="space-y-2">
        {!enrolled && <Link href={ROUTES.enroll} className={cta}>Bắt đầu lộ trình<ArrowRight aria-hidden="true" /></Link>}
        {confirm ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border border-border bg-card px-4 py-3 text-sm">
            <span className="min-w-0 flex-1">Làm lại sẽ thay kết quả và việc ôn theo kết quả.</span>
            <span className="flex gap-2">
              <button type="button" onClick={() => setConfirm(false)} className={cn(buttonVariants({ variant: 'ghost' }), 'min-h-11 px-4')}>Hủy</button>
              <button type="button" onClick={onRedo} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>Làm lại</button>
            </span>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirm(true)} className={secondary}>Làm lại kiểm tra</button>
        )}
      </div>
    </div>
  );
}

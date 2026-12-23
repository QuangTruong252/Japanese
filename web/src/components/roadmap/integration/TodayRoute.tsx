'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TodayBlock, type TodayBlockProps } from '@/components/roadmap/main/TodayBlock';
import { ActiveDraftRows } from '@/components/practice/ActiveDraftRows';
import { useActiveDrafts } from '@/lib/active-drafts';
import { ListRow } from '@/components/PaperKit';
import { buttonVariants } from '@/components/ui/button';
import { useDueSummary } from '@/lib/use-due-summary';
import { useDueClock } from '@/lib/use-due-clock';
import { lessonAction, pickBeforeStart } from '@/lib/roadmap-december';
import { WEEK1_TEST_ID } from '@/lib/roadmap-n5';
import { BlockSkeleton, ErrorNotice } from '@/components/roadmap/main/shared';
import { useRoadmap, type RoadmapState } from '@/components/roadmap/Provider';
import { ManualRecovery } from '@/components/roadmap/recovery/ManualRecovery';
import { Week0Today } from '@/components/roadmap/week0/Week0Today';
import { useWeek0 } from '@/components/roadmap/week0/use-week0';
import { testDoneEvidence } from '@/lib/week0';
import { WEEK0_HREF } from '@/lib/week0-storage';
import { useRoadmapEnv } from '@/components/roadmap/Root';
import type { ChangeSet, Day, Failure, Work } from '@/lib/roadmap-contract';
import {
  keepRestOpen, dayInZone, launchReason, movedTo, planShift, staleResume, startWork, templateFor,
  unplacedOpen, waitingByDay, weekOfPlan,
} from '@/lib/roadmap-integration';
import { clockFor, noBreak, remainingMinutes } from '@/lib/roadmap-main';
import { isReservedDay } from '@/lib/roadmap-recovery';
import { cn } from '@/lib/utils';
import { useAlive, useCalendar, useGuard, useHistory } from './hooks';

const OPEN = ['pending', 'active', 'blocked'];

/**
 * Khối Hôm nay đã nối dữ liệu: lập ngày khi đã đến ngày, mở phiên sau khi kiểm, panel Đổi thời gian.
 * `freeStudy` là phần học tự do của trang chủ, luôn còn lối vào.
 */
export function TodayRoute({ freeStudy, frame }: { freeStudy?: ReactNode; frame?: TodayBlockProps['frame'] }) {
  const env = useRoadmapEnv();
  const { today, plan } = env;
  const rm = useRoadmap(today);
  const store = rm.actions;
  const enrollment = rm.status === 'ready' || rm.status === 'empty' ? rm.enrollment : null;
  const hist = useHistory(store, enrollment?.id ?? null);
  const history = hist.history;
  const shift = planShift(plan, enrollment);
  const template = templateFor(plan, shift, today);
  const rawWeek = weekOfPlan(plan, shift, today);
  // Tổng thẻ đến hạn dùng chung với huy hiệu và /on-tap; 0 thẻ thì không hiện dòng ôn.
  const { dueNow: dueCount, loading: dueLoading } = useDueSummary(useDueClock());
  const { practiceDraft } = useActiveDrafts();

  // ---- Lập ngày ----
  const [ensureError, setEnsureError] = useState<{ key: string; failure: Failure } | null>(null);
  const [ensureRetry, setEnsureRetry] = useState(0);
  // Bản thử chạy theo đồng hồ cố định của tình huống, không theo giờ máy.
  const clock = clockFor(env.preview, env.now);
  const tried = useRef(new Set<string>());
  const ensureId = useRef<{ key: string; id: string } | null>(null);
  const ensureKey = enrollment ? [enrollment.id, today, enrollment.version, ensureRetry].join(':') : null;
  const canEnsure = !!enrollment && enrollment.state === 'active' && !!template &&
    today >= enrollment.start && today <= enrollment.exam;
  // Ngày đã được giữ chỗ bằng việc dời đến vẫn phải lập phần của chính nó; ngày nghỉ thì không có gì để lập.
  const reserved = canEnsure && rm.status === 'ready' && isReservedDay(rm.snapshot) && !template!.rest && template!.totalMinutes > 0;
  const ready = (rm.status === 'empty' || reserved) && canEnsure && hist.status === 'ready' && !hist.refreshing;
  useEffect(() => {
    if (!ready || !enrollment || !ensureKey || tried.current.has(ensureKey)) return;
    tried.current.add(ensureKey);
    let live = true;
    (async () => {
      // Một mốc cho cả lượt: ngày của mốc phải còn là hôm nay trước khi đọc và trước khi gửi, không thì bỏ lượt
      // này (đồng hồ cập nhật sẽ đổi khóa và lập lại cho đúng ngày).
      const at = clock();
      if (dayInZone(at, enrollment.zone) !== today) return;
      const inputs = await env.readInputs(enrollment, history, at);
      if (!live || dayInZone(clock(), enrollment.zone) !== today) return;
      if (!inputs.ok) { setEnsureError({ key: ensureKey, failure: inputs }); return; }
      // Cùng ý định giữ cùng requestId qua lần thử lại để ghi lặp không nhân đôi ngày.
      const base = enrollment.id + ':' + today + ':' + enrollment.version;
      if (ensureId.current?.key !== base) ensureId.current = { key: base, id: 'ensure:' + base + ':' + crypto.randomUUID() };
      const done = await store.ensureDay({
        ...inputs.value, enrollmentId: enrollment.id, requestId: ensureId.current.id, expectedVersion: enrollment.version,
      });
      if (!live) return;
      // Thành công phát tín hiệu nên Provider tự đọc lại; chỉ cần xóa lỗi cũ.
      setEnsureError(done.ok ? null : { key: ensureKey, failure: done });
    })();
    const attempts = tried.current;
    return () => { live = false; attempts.delete(ensureKey); };
    // history chỉ cần cho reservedIds lúc bắt đầu; đổi nó không được kích hoạt lại việc lập ngày.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, ensureKey, enrollment?.id]);

  // ---- Kiểm tra đầu tuần 1 đã làm thì việc thứ Hai tự xong ----
  const week0Result = useWeek0().result;
  const autoDone = useRef(new Set<string>());
  useEffect(() => {
    if (env.preview || !enrollment || enrollment.state !== 'active' || !history) return;
    const works = history.snapshots.flatMap(s => s.work);
    const request = testDoneEvidence({ works, evidence: history.evidence, result: week0Result, enrollmentId: enrollment.id });
    const work = request && works.find(w => w.id === request.workId);
    if (!work || !request || autoDone.current.has(request.requestId)) return;
    autoDone.current.add(request.requestId);
    void store.record(request, work.version).then(r => { if (r.ok) hist.reload(); else autoDone.current.delete(request.requestId); });
    // store và hist.reload đổi theo mỗi lần vẽ; việc ghi chỉ phụ thuộc lịch sử và kết quả.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, week0Result, enrollment?.id, enrollment?.state, env.preview]);

  // ---- Mở phiên ----
  const guard = useGuard();
  const alive = useAlive();
  const [starting, setStarting] = useState<string | null>(null);
  const [startFailure, setStartFailure] = useState<Failure | null>(null);
  function onStart(work: Work) {
    void guard(async () => {
      setStarting(work.id);
      setStartFailure(null);
      const result = await startWork({
        store, work, today, catalog: env.catalog, readDrafts: env.readDrafts, preview: env.preview,
        clock: () => new Date(),
        // Kết quả đến muộn sau khi người học đã sang màn khác không kéo họ quay lại phiên học.
        go: launch => !alive.current ? { ok: false, code: 'conflict', detail: 'left' }
          : rm.launch ? rm.launch(launch) : { ok: false, code: 'unavailable', detail: 'preview-runner-blocked' },
      });
      if (!alive.current) return;
      if (!result.ok) setStartFailure(result);
      setStarting(null);
    });
  }

  // ---- Panel Đổi thời gian và Xếp bù ----
  const [panel, setPanel] = useState<'budget' | 'recover' | null>(() =>
    env.initialPanel === 'budget' || env.initialPanel === 'recovery' ? 'budget' : null);
  const BudgetPanel = rm.panels?.budget;
  const [applyError, setApplyError] = useState<Failure | null>(null);
  const calendar = useCalendar(enrollment, history);
  const resume = useMemo(
    () => staleResume(history, today, enrollment ? env.readDrafts(enrollment.id) : []),
    [history, today, enrollment, env],
  );

  // Việc kiểm tra thứ Hai còn mở trong danh sách thì lối vào riêng của Kiểm tra bài 1–14 chỉ làm trùng.
  const testInList = rm.status === 'ready' && rm.snapshot.work.some(w => w.templateId === WEEK1_TEST_ID && ['pending', 'active'].includes(w.status));
  const ensureHere = ensureError && ensureError.key === ensureKey ? ensureError.failure : null;
  const state: RoadmapState = ensureHere && (rm.status === 'empty' || reserved) ? { status: 'error', error: ensureHere }
    : reserved ? { status: 'loading' }
    : rm.status === 'empty' && hist.status === 'error' ? { status: 'error', error: hist.error }
    : rm;
  const onRetry = () => {
    if (ensureHere) {
      setEnsureError(null);
      setEnsureRetry(n => n + 1);
      // Lỗi học liệu thì nạp lại nguồn, không thử lại với catalog cũ.
      if (ensureHere.code === 'unavailable' || ensureHere.detail === 'catalog') env.retrySources();
    } else if (hist.status === 'error') { hist.reload(); rm.reload(); }
    else rm.reload();
  };

  if (panel) {
    const close = () => setPanel(null);
    const shell = (body: ReactNode) => (
      <div className="mx-auto w-full max-w-3xl space-y-3 px-1 py-2">
        {body}
        <button type="button" onClick={close} className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-4 text-sm font-medium">Đóng</button>
      </div>
    );
    if (hist.status === 'error' && !history) return shell(<ErrorNotice error={hist.error} onRetry={hist.reload} />);
    if (!history || !calendar || !enrollment) return shell(<BlockSkeleton />);
    if (panel === 'recover') {
      return (
        <div className="mx-auto w-full max-w-3xl px-1 py-2">
          <ManualRecovery
            calendar={calendar} history={history}
            onApply={async (change, offered) => {
              const r = await env.applyMove(store, change, offered);
              if (r.ok) { hist.reload(); rm.reload(); }
              return r;
            }}
            onClose={close}
          />
        </div>
      );
    }
    if (BudgetPanel && rm.status === 'ready') {
      const left = rm.snapshot.work.filter(w => OPEN.includes(w.status)).reduce((n, w) => n + remainingMinutes(w), 0);
      // Ngày nghỉ chỉ mở theo tập người học đã chọn trong panel, không suy từ việc được dời vào.
      const apply = (change: ChangeSet, restDays: readonly Day[]) => {
        setApplyError(null);
        return env.applyMove(store, change, keepRestOpen(calendar, restDays));
      };
      return (
        <div className="mx-auto w-full max-w-3xl px-1 py-2">
          <BudgetPanel
            day={today} snapshot={rm.snapshot} calendar={calendar} remainingMinutes={left}
            onApply={async (change, restDays = []) => { const r = await apply(change, restDays); if (!r.ok) setApplyError(r); return r; }}
            onClose={close}
            busy={hist.status === 'ready' && hist.refreshing}
            error={applyError ?? (hist.status === 'error' ? hist.error : null)} empty={false}
          />
        </div>
      );
    }
    return shell(<p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-sm">Hôm nay không còn việc để đổi thời gian.</p>);
  }

  const canBudget = !!BudgetPanel && rm.status === 'ready' && rm.enrollment.state === 'active' &&
    rm.snapshot.work.some(w => OPEN.includes(w.status));
  const canRecover = !!enrollment && enrollment.state === 'active' && !!history && (unplacedOpen(history) > 0 ||
    history.snapshots.some(sn => sn.daily.day < today && sn.work.some(w => OPEN.includes(w.status))));
  const isBefore = !env.preview && !!enrollment && enrollment.state !== 'ended' && today < enrollment.start;
  // Chọn việc trước khi biết số thẻ thì nút chính đổi đích sau khi đã hiện.
  const waitingDue = isBefore && dueLoading;
  const before = isBefore && !dueLoading
    ? pickBeforeStart({ day: today, dueCount, hasPracticeDraft: practiceDraft !== null }) : null;
  const afterMain = (
    <>
      {/* Bản thử không đọc nháp thật. */}
      {!env.preview && <ActiveDraftRows includeVocab />}
      {resume && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border border-border bg-card px-4 py-3 text-sm">
          <span className="min-w-0 flex-1">Phiên học dở của ngày {resume.day.slice(8)}/{resume.day.slice(5, 7)}: {resume.title}</span>
          <button
            type="button" disabled={starting === resume.id} onClick={() => onStart(resume)}
            className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 rounded-full px-4')}
          >
            {starting === resume.id ? 'Đang mở' : 'Tiếp tục'}
          </button>
        </div>
      )}
      {before && before.rest.length > 0 && (
        <section className="space-y-2 pt-6" aria-labelledby="before-work">
          <div>
            <h2 id="before-work" className="text-lg font-semibold text-foreground">Việc hôm nay</h2>
            <p className="text-sm text-muted-foreground">{noBreak('Mục tiêu 31/12: xong bài 14')}</p>
          </div>
          {before.rest.map(([title, href, detail]) => <ListRow key={href + title} href={href} title={title} detail={detail} />)}
        </section>
      )}
    </>
  );
  return (
    <div className="space-y-3">
      {startFailure && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-foreground">
          <span className="min-w-0 flex-1">{launchReason(startFailure)}</span>
          {(startFailure.code === 'storage' || startFailure.code === 'conflict') && (
            <button
              type="button"
              onClick={() => { setStartFailure(null); rm.reload(); }}
              className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-4 font-medium"
            >
              Tải lại
            </button>
          )}
        </div>
      )}
      <TodayBlock
        frame={frame}
        beforeAction={before ? lesson => before.primary ?? lessonAction(lesson.number, lesson.title) : undefined}
        afterMain={afterMain}
        state={waitingDue ? { status: 'loading' } : state}
        today={today}
        template={template}
        week={rawWeek}
        onRetry={onRetry}
        onRecover={canRecover ? () => setPanel('recover') : undefined}
        onStart={onStart}
        startingId={starting}
        moved={{ day: movedTo(history, today) }}
        unplaced={unplacedOpen(history)}
        unplacedToday={waitingByDay(history)[today] ?? 0}
        onBudget={canBudget ? () => setPanel('budget') : undefined}
        // Bản thử không mở được dữ liệu học thật nên không có lối ôn tự do.
        extraReviewHref={!env.preview && rm.status === 'ready' && rm.snapshot.outstandingDue > 0 ? '/on-tap' : undefined}
        freeStudy={freeStudy}
        // Hàng đợi ôn theo kết quả đọc dữ liệu học thật nên không có trong bản thử.
        beforeStart={!env.preview && enrollment ? <Week0Today today={today} start={enrollment.start} zone={env.plan.zone} /> : undefined}
        directLink={w => (!env.preview && w.templateId === WEEK1_TEST_ID ? { href: WEEK0_HREF, label: 'Làm bài kiểm tra' } : null)}
        afterWork={!env.preview && enrollment && rawWeek?.week === 1 && today >= enrollment.start
          ? <Week0Today today={today} start={enrollment.start} zone={env.plan.zone} testInList={testInList} /> : undefined}
      />
    </div>
  );
}

'use client';

import { useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { WorkDetail } from '@/components/roadmap/main/WorkDetail';
import { BlockSkeleton, ErrorNotice } from '@/components/roadmap/main/shared';
import { useRoadmap, type ProgressPanelProps } from '@/components/roadmap/Provider';
import { useRoadmapEnv } from '@/components/roadmap/Root';
import type { Evidence, EvidenceRequest, Failure, Work } from '@/lib/roadmap-contract';
import { groupExamWork } from '@/lib/roadmap-exams';
import { saveWeeklyAssessment } from '@/lib/roadmap-weekly-write';
import {
  canResumeStale, findWork, launchReason, taskOf, manualRequestId, startWork, undoRequestId,
} from '@/lib/roadmap-integration';
import { summarize, weekOf } from '@/lib/roadmap-progress';
import { ExamHost } from './ExamHost';
import { useAlive, useGuard, useHistory } from './hooks';

type ProgressWithReload = ComponentType<ProgressPanelProps & { onReload?: () => void }>;
const noWork: readonly Work[] = [];

/** Chi tiết một việc (?work=): xác nhận thủ công, hoàn tác, mở phiên, tiến độ tuần và thi thử. */
export function WorkRoute({ id }: { id: string }) {
  const env = useRoadmapEnv();
  const { today, plan, catalog } = env;
  const rm = useRoadmap(today);
  const store = rm.actions;
  const enrollment = rm.status === 'ready' || rm.status === 'empty' ? rm.enrollment : null;
  const hist = useHistory(store, enrollment?.id ?? null);
  const history = hist.history;
  const work = findWork(history, id);
  const allWork = useMemo(
    () => (history ? [...history.snapshots.flatMap(s => s.work), ...history.unplaced] : noWork), [history],
  );

  const guard = useGuard();
  const alive = useAlive();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [notice, setNotice] = useState<Failure | null>(null);
  // Cùng ý định giữ cùng mốc thời gian, vì store so cả nội dung khi gặp yêu cầu lặp lại.
  const stamps = useRef(new Map<string, string>());
  const atFor = (key: string) => {
    const known = stamps.current.get(key);
    if (known) return known;
    // Bản thử dùng đồng hồ cố định của tình huống để số liệu theo ngày không lệch theo ngày máy.
    const fresh = env.preview ? env.now : new Date().toISOString();
    stamps.current.set(key, fresh);
    return fresh;
  };

  async function send(request: EvidenceRequest, version: number) {
    const result = await store.record(request, version);
    if (!alive.current) return;
    setFailure(result.ok ? null : result);
    if (result.ok) stamps.current.delete(request.requestId);
    else if (result.code === 'conflict') hist.reload();
  }
  const onConfirm = (w: Work) => void guard(async () => {
    if (!enrollment) return;
    setBusy(true);
    const requestId = manualRequestId(w);
    await send({
      id: requestId, requestId, enrollmentId: enrollment.id, workId: w.id, at: atFor(requestId), source: 'manual',
      targetIds: w.targetIds.filter(t => !w.completedIds.includes(t) && !w.exemptIds.includes(t)),
    }, w.version);
    if (alive.current) setBusy(false);
  });
  const onUndo = (w: Work, evidence: Evidence) => void guard(async () => {
    if (!enrollment) return;
    setBusy(true);
    const requestId = undoRequestId(w, evidence.id);
    await send({
      id: requestId, requestId, enrollmentId: enrollment.id, workId: w.id, at: atFor(requestId), source: 'undo',
      reverses: evidence.id, targetIds: evidence.targetIds,
    }, w.version);
    if (alive.current) setBusy(false);
  });
  const onStart = (w: Work) => void guard(async () => {
    setBusy(true);
    setNotice(null);
    const result = await startWork({
      store, work: w, today, catalog, readDrafts: env.readDrafts, preview: env.preview, clock: () => new Date(),
      // Kết quả đến muộn sau khi người học đã rời màn này không điều hướng.
      go: launch => !alive.current ? { ok: false, code: 'conflict', detail: 'left' }
        : rm.launch ? rm.launch(launch) : { ok: false, code: 'unavailable', detail: 'preview-runner-blocked' },
    });
    if (!alive.current) return;
    if (!result.ok) setNotice(result);
    setBusy(false);
  });

  // ---- Panel tiến độ và thi thử ----
  const lesson = work?.lesson ?? null;
  const task = work ? taskOf(plan, work.templateId) : null;
  const examWeek = enrollment && work ? weekOf(enrollment, work.originalDay) : null;

  if (rm.status === 'loading' || (enrollment && hist.status === 'loading')) {
    return <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6"><BlockSkeleton rows={2} /></div>;
  }
  if (rm.status === 'error') return <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6"><ErrorNotice error={rm.error} onRetry={rm.reload} /></div>;
  if (hist.status === 'error' && !history) return <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6"><ErrorNotice error={hist.error} onRetry={hist.reload} /></div>;

  let panel: ReactNode;
  if (work && enrollment && history) {
    const Progress = rm.panels?.progress as ProgressWithReload | undefined;
    // Checklist đã dời sang tuần khác vẫn là của tuần gốc: lưu theo tuần gốc mới hoàn thành đúng selfcheck/plan.
    const week = weekOf(enrollment, work.originalDay);
    if (work.mode === 'checklist' && Progress && week) {
      panel = (
        <Progress
          day={today} week={week} history={history} progress={summarize(history, today, week)}
          onSave={a => saveWeeklyAssessment(store, a, new Date().toISOString())} onClose={() => env.go('/lo-trinh?tuan=' + week)} onReload={hist.reload}
          empty={false} busy={hist.status === 'ready' && hist.refreshing} error={failure}
        />
      );
    } else if (work.mode === 'mock' && examWeek && work.examId) {
      const group = groupExamWork(allWork).find(g => g.examId === work.examId && g.workIds.includes(work.id));
      panel = (
        <ExamHost
          enrollmentId={enrollment.id} week={examWeek} originalDay={work.originalDay} tentative={enrollment.tentative}
          work={allWork} reload={hist.reload}
          day={today} examId={work.examId} workIds={group?.workIds ?? [work.id]} attempts={history.assessments}
          milestone={plan.milestones.find(m => m.id === work.examId) ?? null} onSave={store.saveAssessment}
          onClose={() => env.go('/lo-trinh?work=' + encodeURIComponent(work.id), 'replace')}
          empty={false} busy={hist.status === 'ready' && hist.refreshing} error={failure}
        />
      );
    }
  }

  const external = lesson !== null && (catalog.unsupportedLessons.includes(lesson) || task?.external === true);
  const loadFailed = lesson !== null && catalog.unavailableLessons.includes(lesson);
  return (
    <>
      {notice && (
        <div role="alert" className="mx-auto mb-2 w-full max-w-3xl rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm sm:px-6">
          {launchReason(notice)}
        </div>
      )}
      <WorkDetail
        work={work}
        enrollment={enrollment}
        today={today}
        evidence={history?.evidence.filter(e => e.workId === id) ?? []}
        guide={task?.details ?? null}
        external={external}
        loadFailed={loadFailed}
        busy={busy}
        error={failure}
        resumable={!!work && !!enrollment && canResumeStale(work, today, env.readDrafts(enrollment.id))}
        panel={panel}
        onStart={onStart}
        onConfirm={onConfirm}
        onUndo={onUndo}
        onRetry={() => { env.retrySources(); hist.reload(); }}
        backHref={env.hrefOf('/')}
      />
    </>
  );
}

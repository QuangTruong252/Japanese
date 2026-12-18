'use client';

import { useRef, useState, type ComponentType } from 'react';
import { cn } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button';
import type { ExamPanelProps } from '../Provider';
import type { Assessment } from '@/lib/roadmap-contract';
import {
  attendanceId, attendanceRequest, coverageOf, groupExamWork, isRealExam,
  type Coverage, type ExamContext,
} from '@/lib/roadmap-exams';
import { formatDay, noBreak } from '@/lib/roadmap-main';
import { BlockSkeleton, ErrorNotice } from '../main/shared';
import { AttemptEditor, ExamEntry, useAssessmentSave, type EditSession } from './ExamEntry';

const COVERAGE_LABEL: Record<Coverage, string> = { real: 'Thi thật', partial: 'Đề một phần', full: 'Đề đủ phần' };
const ATTENDANCE = [
  { value: 'pending', label: 'Chưa rõ' },
  { value: 'attended', label: 'Đã dự thi' },
  { value: 'absent', label: 'Vắng' },
] as const;

function Attendance({ examId, ctx, attempts, busy, onSave }: {
  examId: string; ctx: ExamContext; attempts: Assessment[]; busy: boolean; onSave: ExamPanelProps['onSave'];
}) {
  const existing = attempts.find(a => a.id === attendanceId(ctx.enrollmentId, examId) && a.type === 'exam');
  const current = existing?.type === 'exam' ? existing.payload.attendance : 'pending';
  const [choice, setChoice] = useState(current);
  const saver = useAssessmentSave(onSave, ctx.newRequestId);
  const [saved, setSaved] = useState(false);
  const lock = busy || saver.saving;
  async function submit() {
    const result = await saver.save(
      [choice, existing?.version ?? 0, examId].join('|'),
      (requestId, at) => attendanceRequest(ctx, examId, choice, existing, requestId, at),
    );
    if (result && !result.ok && result.code === 'conflict') ctx.reload?.();
    setSaved(!!result?.ok);
  }
  return (
    <fieldset disabled={lock} className="space-y-2">
      <legend className="text-sm font-semibold">Tham dự</legend>
      <div role="radiogroup" aria-label="Trạng thái tham dự" className="flex flex-wrap gap-2">
        {ATTENDANCE.map(o => (
          <label
            key={o.value}
            className={cn(
              'flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring',
              choice === o.value ? 'border-primary bg-primary/10 font-medium' : 'border-border bg-card',
            )}
          >
            <input type="radio" name="attendance" value={o.value} checked={choice === o.value} onChange={() => { setChoice(o.value); setSaved(false); }} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Chỉ ghi việc đã dự hay vắng, không phải kết quả thi.</p>
      {saver.error && <ErrorNotice error={saver.error} onRetry={saver.error.code === 'conflict' ? ctx.reload : () => void submit()} />}
      {saved && !saver.error && choice === current && <p role="status" className="text-sm text-success">Đã lưu.</p>}
      <button type="button" onClick={() => void submit()} disabled={lock || choice === current} className={cn(buttonVariants({ variant: 'default' }), 'min-h-11 rounded-full px-4')}>
        {saver.saving ? 'Đang lưu' : 'Lưu'}
      </button>
    </fieldset>
  );
}

function Panel(props: ExamPanelProps & { ctx: ExamContext }) {
  const { ctx, examId, day, workIds, attempts, milestone, onSave, onClose, busy, error, empty } = props;
  const real = isRealExam(examId, milestone);
  const coverage = coverageOf(examId, milestone);
  const groups = groupExamWork(ctx.work ?? []);
  // Nhóm theo việc được giao; không có thì theo đề và ngày gốc do I truyền.
  const group = groups.find(g => g.examId === examId && g.workIds.some(id => workIds.includes(id)))
    ?? groups.find(g => g.examId === examId && (!ctx.originalDay || g.originalDay === ctx.originalDay)) ?? null;
  const originalDay = ctx.originalDay ?? group?.originalDay ?? milestone?.date ?? day;
  const date = milestone?.date ?? group?.originalDay ?? day;

  // Phiên sửa thuộc panel, không thuộc đề đang xem: đổi đề giữa chừng không làm mất nháp
  // và không đổi nơi ghi.
  const [session, setSession] = useState<(EditSession & { id: number }) | null>(null);
  const counter = useRef(0);
  const saver = useAssessmentSave(onSave, ctx.newRequestId);

  if (busy && empty) return <BlockSkeleton rows={2} />;

  if (session) {
    const elsewhere = session.examId !== examId || session.originalDay !== originalDay;
    return (
      <section aria-label="Nhập kết quả thi thử" className="space-y-4">
        {elsewhere && (
          <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-sm">
            Đang sửa {session.milestone?.name ?? session.examId}. Lưu nháp hoặc bỏ để mở đề khác.
          </p>
        )}
        <AttemptEditor
          key={session.id}
          session={session}
          attempts={attempts}
          ctx={ctx}
          disabled={busy}
          parentError={error}
          saver={saver}
          onClose={() => { setSession(null); saver.clear(); }}
        />
      </section>
    );
  }

  return (
    <section aria-label="Thi thử" className="space-y-4">
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">{milestone?.name ?? 'Đề thi thử'}</h2>
        <p className="text-sm text-muted-foreground">
          {COVERAGE_LABEL[coverage]}
          {milestone ? ` · ${milestone.level}` : ''} · {noBreak(formatDay(date))}
          {real && ctx.tentative ? ' (dự kiến)' : ''}
        </p>
        {milestone?.scope && <p className="text-sm">{milestone.scope}</p>}
      </header>

      {group && group.sections.length > 0 && !real && (
        <div className="space-y-1 text-sm">
          <ul aria-label="Các phần theo lịch" className="space-y-1">
            {group.sections.map(name => <li key={name}>{name}</li>)}
          </ul>
          <p className="text-muted-foreground">{noBreak(`Tổng ${group.minutes} phút`)}</p>
        </div>
      )}

      {error && !ctx.results && <ErrorNotice error={error} />}
      {real
        ? <Attendance key={examId} examId={examId} ctx={ctx} attempts={attempts} busy={busy} onSave={onSave} />
        : ctx.results && (
          <ExamEntry
            examId={examId}
            originalDay={originalDay}
            attempts={attempts}
            busy={busy}
            error={error}
            onOpen={attempt => { setSession({ id: ++counter.current, examId, originalDay, attempt, milestone, group }); }}
          />
        )}

      <button type="button" onClick={onClose} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 rounded-full px-4')}>
        Đóng
      </button>
    </section>
  );
}

/**
 * Tạo panel đúng ExamPanelProps. Props của hợp đồng không mang mã lần tham gia và tuần,
 * nên I truyền ngữ cảnh một lần. Giữ kết quả ổn định theo phiên, đừng gọi lại mỗi lần render.
 * Bản R1 (mặc định) chỉ có lịch và xác nhận dự thi; bật `results` cho R2.
 */
export function createExamPanel(ctx: ExamContext): ComponentType<ExamPanelProps> {
  return function ExamPanel(props) {
    return <Panel {...props} ctx={ctx} />;
  };
}

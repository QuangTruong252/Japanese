import type { ReactNode } from 'react';
import type { History, Progress } from '@/lib/roadmap-contract';
import { formatDM, noBreak } from '@/lib/roadmap-main';
import { dayKind, type DayKind } from '@/lib/roadmap-progress';
import { recallStatus } from '@/lib/roadmap-progress-checklist';

const KIND_TEXT: Record<Exclude<DayKind, 'working'>, string> = {
  before: 'Chưa bắt đầu', ended: 'Đã kết thúc', paused: 'Tạm dừng',
  unassigned: 'Chưa giao', waiting: 'Chờ xếp', rest: 'Nghỉ', noRequired: 'Không có việc',
};

function formatActive(ms: number | null): string {
  if (ms === null) return 'Chưa đo';
  const min = Math.floor(ms / 60_000);
  if (min < 1) return 'Dưới 1 phút';
  return min < 60 ? min + ' phút' : Math.floor(min / 60) + ' giờ ' + (min % 60) + ' phút';
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-xl border border-border bg-card px-4 py-3">
      <dt className="text-base text-foreground">{label}</dt>
      <dd className="text-base font-semibold text-foreground tabular-nums">{children}</dd>
    </div>
  );
}

const Sub = ({ children }: { children: ReactNode }) => (
  <span className="block text-right text-sm font-normal text-muted-foreground">{children}</span>
);

export function SummaryBlock({ history, progress }: { history: History; progress: Progress }) {
  const { daily, weekly, unplaced } = progress;
  const kind = dayKind(history, progress.day);
  const dayText = kind === 'working' ? daily.done + '/' + daily.required : KIND_TEXT[kind];
  const recent = progress.skills;
  return (
    <>
      <section aria-labelledby="summary-title" className="space-y-3">
        <h2 id="summary-title" className="text-lg font-semibold text-foreground">Tiến độ</h2>
        <dl className="space-y-2">
          <Row label="Hôm nay">
            {dayText}
            {kind === 'working' && daily.full && <Sub>Đủ kế hoạch</Sub>}
            {(daily.deferred > 0 || daily.skipped > 0) && (
              <Sub>
                {[daily.deferred > 0 && 'Chuyển ' + daily.deferred, daily.skipped > 0 && 'Bỏ qua ' + daily.skipped]
                  .filter(Boolean).join(' · ')}
              </Sub>
            )}
          </Row>
          <Row label="Tuần này">
            {weekly.required > 0 ? weekly.done + '/' + weekly.required : 'Chưa có việc'}
            {weekly.required > 0 && <Sub>{'Đến hôm nay'}</Sub>}
            {weekly.done > 0 && <Sub>{'Đúng hạn ' + weekly.onTime + ' · Muộn ' + weekly.late}</Sub>}
            {weekly.planned > weekly.required && <Sub>{'Kế hoạch ' + weekly.planned + ' việc'}</Sub>}
          </Row>
          {unplaced.length > 0 && <Row label="Chờ xếp">{unplaced.length}</Row>}
          <Row label="Thời gian học">{formatActive(progress.activeMs)}</Row>
        </dl>
      </section>
      <section aria-labelledby="recall-title" className="space-y-3">
        <h2 id="recall-title" className="text-lg font-semibold text-foreground">Nhớ từ</h2>
        {recent.length === 0 ? (
          <p className="text-base text-muted-foreground">Chưa đủ dữ liệu</p>
        ) : (
          <dl className="space-y-2">
            {recent.map(s => (
              <Row key={s.from} label={noBreak(formatDM(s.from) + '–' + formatDM(s.to))}>
                {s.correct + '/' + s.total}
                <Sub>{recallStatus({ correct: s.correct, total: s.total }) === 'passed' ? 'Đạt' : 'Cần ôn'}</Sub>
              </Row>
            ))}
          </dl>
        )}
      </section>
    </>
  );
}

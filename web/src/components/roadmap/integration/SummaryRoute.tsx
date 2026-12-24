'use client';

import Link from 'next/link';
import type { ComponentType } from 'react';
import { BlockSkeleton, ErrorNotice, TopBar } from '@/components/roadmap/main/shared';
import { useRoadmap, type ProgressPanelProps } from '@/components/roadmap/Provider';
import { useRoadmapEnv } from '@/components/roadmap/Root';
import { BackupReminder } from '@/components/settings/BackupReminder';
import { summarize } from '@/lib/roadmap-progress';
import { saveWeeklyAssessment, weekScope } from '@/lib/roadmap-weekly-write';
import { useHistory } from './hooks';

/** /lo-trinh/tuan/N/tong-ket: tự kiểm tra cuối tuần ở trang riêng, mở từ Lịch tuần và Cá nhân. */
export function SummaryRoute({ week }: { week: number }) {
  const env = useRoadmapEnv();
  const { plan, today } = env;
  const rm = useRoadmap(today);
  const enrollment = rm.status === 'ready' || rm.status === 'empty' ? rm.enrollment : null;
  const hist = useHistory(rm.actions, enrollment?.id ?? null);
  const Panel = rm.panels?.progress as ComponentType<ProgressPanelProps & { onReload?: () => void }> | undefined;
  const back = env.hrefOf('/lo-trinh?tuan=' + week);
  const shell = (body: React.ReactNode) => <div className="mx-auto w-full max-w-3xl px-4 pb-8 sm:px-6 lg:px-8"><TopBar href={back} label="Lịch tuần" />{body}</div>;

  if (!Number.isInteger(week) || week < 1 || week > plan.weeks.length) {
    return shell(<p role="status" className="py-4">Tuần này không có trong lịch.</p>);
  }
  if (rm.status === 'loading' || (enrollment && hist.status === 'loading')) return shell(<BlockSkeleton rows={2} />);
  if (rm.status === 'error') return shell(<ErrorNotice error={rm.error} onRetry={rm.reload} />);
  if (hist.status === 'error' && !hist.history) return shell(<ErrorNotice error={hist.error} onRetry={hist.reload} />);
  if (!enrollment || !hist.history) {
    return shell(
      <div className="space-y-4 py-4">
        <p role="status">Bạn chưa tham gia lộ trình nên chưa có tuần để tự kiểm tra.</p>
        <Link href="/lo-trinh/bat-dau" className="inline-flex min-h-11 items-center rounded-full bg-secondary px-4 text-sm font-medium">Xem lộ trình</Link>
      </div>,
    );
  }
  if (!Panel) return shell(<p role="status" className="py-4">Phần tự kiểm tra chưa sẵn sàng.</p>);
  // Chặn theo ngày hiện tại và ngày tham gia kể cả khi mở thẳng link; trước joinedOn thì không có gì để ghi.
  const scope = weekScope(enrollment, week, env.now);
  if (scope === 'before-join') {
    return shell(<p role="status" className="py-4">Tuần này trước ngày bạn tham gia lộ trình nên không có phần tự kiểm tra.</p>);
  }
  // Tuần chưa đến: để panel tự khóa bằng progress của tuần hiện tại (progress.week < week).
  const progress = summarize(hist.history, today, scope === 'future' ? undefined : week);
  return shell(
    <>
      <Panel
        day={today} week={week} history={hist.history} progress={progress}
        onSave={a => saveWeeklyAssessment(rm.actions, a, env.preview ? env.now : new Date().toISOString())} onClose={() => env.go('/lo-trinh?tuan=' + week)} onReload={hist.reload}
        empty={false} busy={hist.status === 'ready' && hist.refreshing} error={null}
      />
      {/* Bản thử dùng dữ liệu mẫu, còn nút này xuất dữ liệu thật của máy. */}
      {!env.preview && <div className="mt-8"><BackupReminder /></div>}
    </>,
  );
}

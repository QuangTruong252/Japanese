'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Day, Enrollment, Evidence, Failure, Work } from '@/lib/roadmap-contract';
import {
  ROUTES, STATUS_LABEL, formatDM, latestManualEvidence, noBreak, remainingMinutes, workAccess,
} from '@/lib/roadmap-main';
import { ErrorNotice, StatusMark, TopBar } from './shared';

export type WorkDetailProps = {
  /** Việc tìm theo ?work=; null khi link cũ hoặc sai. */
  work: Work | null;
  enrollment: Enrollment | null;
  today: Day;
  evidence: readonly Evidence[];
  /** Hướng dẫn đã duyệt của mẫu việc (nếu có). Hiển thị nguyên văn. */
  guide?: string | null;
  /** Bài chưa có nội dung trong app (N4): chỉ xác nhận học ngoài app, không mở route N5. */
  external: boolean;
  /** Bài đã hỗ trợ nhưng lỗi tải: cho thử lại, không coi là đã học. */
  loadFailed: boolean;
  busy: boolean;
  error: Failure | null;
  /** Việc dở của ngày trước còn nháp hợp lệ: được tiếp tục, không được ghi gì khác. */
  resumable?: boolean;
  /**
   * Panel Tiến độ hoặc Thi thử (W8/W9) cho mode checklist/mock. Chỉ được render khi việc được phép ghi; khi có
   * panel, panel tự quyết định hoàn thành nên không có nút "Đã xong" chung.
   */
  panel?: ReactNode;
  onStart: (work: Work) => void;
  onConfirm: (work: Work) => void;
  onUndo: (work: Work, evidence: Evidence) => void;
  onRetry: () => void;
  backHref?: string;
};

export function WorkDetail(props: WorkDetailProps) {
  const { work, enrollment, today, evidence, guide, external, loadFailed, busy, error, panel, resumable, backHref = ROUTES.today } = props;
  const manual = work ? latestManualEvidence(evidence, work.id) : null;
  const access = workAccess({ work, enrollment, today, latestManual: manual, resumable });
  const bar = <TopBar href={backHref} label="Hôm nay" />;
  const shell = 'mx-auto w-full max-w-2xl px-4 pb-8 sm:px-6 lg:px-8';

  if (!access.ok || !work) {
    return (
      <div className={shell}>
        {bar}
        <h1 className="pt-2 font-serif text-2xl font-semibold text-foreground">
          {access.ok ? 'Không tìm thấy việc này.' : access.reason}
        </h1>
        <Link href={ROUTES.today} className={cn(buttonVariants({ size: 'quiz' }), 'mt-6 w-full')}>Về hôm nay</Link>
      </div>
    );
  }

  const note =
    enrollment?.state === 'paused' ? 'Lộ trình đang tạm dừng.'
    : enrollment?.state === 'ended' ? 'Lộ trình đã kết thúc.'
    : work.day !== today ? noBreak('Việc của ngày ' + formatDM(work.day) + (access.action === 'resume' ? '. Tiếp tục phiên đang dở.' : access.action === 'start' ? '. Chưa làm, học bù được.' : '. Chỉ xem.'))
    : work.status === 'blocked' ? work.reason ?? 'Cần xử lý trước khi làm.'
    : work.status === 'deferred' ? 'Đã dời sang ngày khác.'
    : work.status === 'skipped' ? 'Đã bỏ qua.'
    : null;
  const minutes = remainingMinutes(work);
  const act = access.action;
  const showPanel = !!panel && act !== 'none';
  const blockedLoad = loadFailed && (act === 'start' || act === 'resume' || act === 'confirm');
  const cta = cn(buttonVariants({ size: 'quiz' }), 'w-full');

  return (
    <div className={shell}>
      {bar}
      <header className="pt-2">
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{work.title}</h1>
        <dl className="mt-3 space-y-1 text-muted-foreground">
          {work.lesson !== null && <div><dt className="sr-only">Bài</dt><dd>{noBreak('Bài ' + work.lesson)}</dd></div>}
          <div><dt className="sr-only">Thời lượng</dt><dd>{noBreak((minutes || work.minutes) + ' phút')}</dd></div>
          <div className="flex items-center gap-1">
            <dt className="sr-only">Trạng thái</dt>
            <dd className="flex items-center gap-1"><StatusMark status={work.status} />{STATUS_LABEL[work.status]}</dd>
          </div>
        </dl>
      </header>

      <div className="mt-6 space-y-6">
        {external && (
          <section aria-labelledby="ext" className="space-y-1">
            <h2 id="ext" className="text-lg font-semibold text-foreground">Học ngoài app</h2>
            <p className="text-muted-foreground">
              {work.lesson !== null ? noBreak('Bài ' + work.lesson + ' chưa có trong app. ') : ''}Học theo giáo trình rồi xác nhận khi xong.
            </p>
          </section>
        )}
        {guide && <p className="whitespace-pre-line text-foreground">{guide}</p>}
        {work.mode === 'manual' && !external && <p className="text-muted-foreground">Tự xác nhận khi xong.</p>}
        {note && <p className="rounded-xl bg-secondary/70 px-4 py-3 text-foreground">{note}</p>}
        {loadFailed && <ErrorNotice error={{ ok: false, code: 'unavailable' }} onRetry={props.onRetry} />}
        {error && <ErrorNotice error={error} onRetry={error.code === 'conflict' ? props.onRetry : undefined} />}
        {showPanel && panel}

        <div className="space-y-2">
          {(act === 'start' || act === 'resume') && (
            <button type="button" disabled={busy || blockedLoad} onClick={() => props.onStart(work)} className={cta}>
              {act === 'resume' ? 'Tiếp tục học' : 'Bắt đầu'}
              <ArrowRight aria-hidden="true" />
            </button>
          )}
          {act === 'confirm' && !panel && (
            <button type="button" disabled={busy || blockedLoad} onClick={() => props.onConfirm(work)} className={cta}>
              {busy ? 'Đang lưu' : error?.code === 'storage' ? 'Thử lại' : 'Đã xong'}
            </button>
          )}
          {act === 'undo' && manual && (
            <button type="button" disabled={busy} onClick={() => props.onUndo(work, manual)} className={cn(buttonVariants({ variant: 'outline', size: 'quiz' }), 'w-full')}>
              Hoàn tác
            </button>
          )}
          {act === 'none' && (
            <Link href={ROUTES.today} className={cn(buttonVariants({ variant: 'outline', size: 'quiz' }), 'w-full')}>Về hôm nay</Link>
          )}
        </div>
      </div>
    </div>
  );
}

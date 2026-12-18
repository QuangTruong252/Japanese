'use client';

import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ProgressPanelProps } from '@/components/roadmap/Provider';
import { ErrorNotice } from '@/components/roadmap/main/shared';
import { noBreak } from '@/lib/roadmap-main';
import { ChecklistSection } from './ChecklistSection';
import { SummaryBlock } from './SummaryBlock';
import { useChecklistDraft } from './use-checklist-draft';

/**
 * `onReload` ngoài hợp đồng panel: I gắn vào đọc lại history. Panel tự gọi khi gặp conflict và khi
 * người học bấm Đọc lại; không có thì chỉ báo và chặn gửi lại.
 */
export function ProgressPanel(props: ProgressPanelProps & { onReload?: () => void }) {
  const { history, progress, week, empty, busy, error, onClose } = props;
  const ended = history.enrollment.state === 'ended';
  const early = progress.week !== null && week > progress.week;
  const locked = busy || ended || early || empty;
  const draft = useChecklistDraft({ history, week, onSave: props.onSave, locked, onReload: props.onReload });

  if (empty) {
    return <p className="text-base text-muted-foreground">Chưa có lộ trình.</p>;
  }

  // Nháp đang chờ đọc lại không gửi được; cho thoát có chủ đích thay vì kẹt trong panel.
  const close = async () => {
    if (draft.conflict || draft.waitingReload || (await draft.flush())) onClose();
  };
  const status = draft.saving || busy ? 'Đang lưu…' : draft.dirty ? 'Chưa lưu' : draft.saved ? 'Đã lưu' : '';
  return (
    <div className="space-y-8">
      <header className="flex items-center justify-between gap-3">
        <h1 className="font-serif text-2xl font-semibold text-foreground">{noBreak('Tuần ' + week)}</h1>
        <button type="button" onClick={close} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>
          Đóng
        </button>
      </header>

      {error && <ErrorNotice error={error} />}
      {progress.week === week && <SummaryBlock history={history} progress={progress} />}

      {(ended || early) && (
        <p className="text-base text-muted-foreground">{ended ? 'Lộ trình đã kết thúc. Chỉ xem.' : 'Chưa đến tuần này.'}</p>
      )}
      <ChecklistSection
        state={draft.state}
        locked={locked}
        onStatus={draft.setStatus}
        onNote={draft.setNote}
        onConfirm={draft.confirm}
      />

      <div aria-live="polite" className="min-h-6 text-sm text-muted-foreground">{status}</div>
      {draft.conflict ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-foreground">
          <span className="min-w-0 flex-1">Dữ liệu vừa đổi ở nơi khác. Bản của bạn chưa lưu.</span>
          <button type="button" onClick={draft.overwrite} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>
            Lưu bản của bạn
          </button>
        </div>
      ) : draft.waitingReload ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-foreground">
          <span className="min-w-0 flex-1">Dữ liệu vừa đổi ở nơi khác. Bản của bạn chưa lưu.</span>
          {props.onReload && (
            <button type="button" onClick={draft.reload} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>
              Đọc lại
            </button>
          )}
        </div>
      ) : draft.error ? (
        <ErrorNotice error={draft.error} onRetry={draft.retry} />
      ) : null}
    </div>
  );
}

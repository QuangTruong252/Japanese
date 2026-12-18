'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { LoaderCircle, TriangleAlert, X } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Calendar, ChangeSet, Day, Failure, History, Result, Snapshot } from '@/lib/roadmap-contract';
import { manualCandidates, manualOffered, previewManual, previewUndo, type ManualItem } from '@/lib/roadmap-recovery';

const showDay = (day: Day) => day.slice(8) + '/' + day.slice(5, 7);

const FAILURE: Record<Failure['code'], string> = {
  conflict: 'Lịch vừa đổi ở nơi khác. Xem lại phương án rồi xác nhận lần nữa.',
  storage: 'Chưa lưu được. Dữ liệu cũ vẫn còn nguyên.',
  unavailable: 'Thiếu dữ liệu để xếp bù.',
  invalid: 'Phương án này chưa hợp lệ. Chọn lại.',
};
const LOCKED: Record<NonNullable<ManualItem['locked']>, string> = {
  draft: 'Đang có bản nháp, học tiếp trước',
  running: 'Đang học dở, học tiếp trước',
  fixed: 'Giờ thi cố định, ghi kết quả hoặc vắng',
};

// Same plan, same id: a retry after a storage failure replays instead of writing twice.
function fingerprint(value: unknown): string {
  const text = JSON.stringify(value);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

type Props = {
  calendar: Calendar;
  history: History;
  initialDay?: Day;
  onApply: (change: ChangeSet, offered: Calendar) => Promise<Result<Snapshot[]>>;
  onClose: () => void;
};
type Sent = { change: ChangeSet; offered: Calendar; undo: boolean };

/** Chọn việc chưa xếp hoặc việc cũ chưa xong, chọn ngày nhận, xem trước rồi mới ghi. Có hoàn tác. */
export function ManualRecovery({ calendar, history, initialDay, onApply, onClose }: Props) {
  const uid = useId();
  const items = useMemo(() => manualCandidates(history, calendar), [history, calendar]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(items
    .filter(i => !i.locked && (initialDay ? !i.backlog && i.work.day === initialDay : i.backlog))
    .map(i => i.work.id)));
  const [target, setTarget] = useState('');
  const [useRest, setUseRest] = useState(false);
  const [keepBacklog, setKeepBacklog] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [done, setDone] = useState<{ change: ChangeSet; offered: Calendar } | null>(null);
  const [undone, setUndone] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const lock = useRef(false);

  const futureDays = useMemo(() => calendar.days
    .filter(d => d.template.day > calendar.today && d.template.day < calendar.exam)
    .map(d => ({ day: d.template.day, rest: d.template.rest })), [calendar]);
  const restDays = useMemo(() => (useRest ? futureDays.filter(d => d.rest).map(d => d.day) : []), [useRest, futureDays]);
  // A rest day carries no room unless the learner opens it, in the preview as much as in the write.
  const shown = useMemo(() => ({
    ...calendar,
    days: calendar.days.map(d => (d.template.rest && !restDays.includes(d.template.day) ? { ...d, capacity: 0 } : d)),
  }), [calendar, restDays]);

  const preview = useMemo(
    () => previewManual(history, shown, { ids: [...picked], to: target || undefined, restDays }),
    [history, shown, picked, target, restDays],
  );
  const view = useMemo(() => {
    if (!preview.ok) return null;
    const rows = [...preview.value.after.flatMap(s => s.work), ...preview.value.unplaced];
    const title = (id: string) => rows.find(w => w.id === id)?.title ?? '';
    const moves = preview.value.moves.map(m => ({ ...m, title: title(m.workId) }));
    return { moved: moves.filter(m => m.to), unplaced: moves.filter(m => !m.to) };
  }, [preview]);
  // Work that leaves a past day for the list of things to handle needs its own agreement.
  const needsKeep = !!view && view.unplaced.some(m => items.some(i => !i.backlog && i.work.day === m.from && i.work.originId === rowOrigin(preview, m.workId)));

  async function send(next: Sent, after: () => void) {
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    setFailure(null);
    setSent(next);
    try {
      const result = await onApply(next.change, next.offered);
      if (result.ok) { setSent(null); after(); } else setFailure(result);
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  function apply() {
    if (!preview.ok || !preview.value.moves.length) return;
    // Rebuild with a request id that follows the content, so only an identical plan can replay.
    const change = { ...preview.value, requestId: calendar.requestId + ':m:' + fingerprint(preview.value) };
    const offered = manualOffered(calendar, change, restDays);
    void send({ change, offered, undo: false }, () => setDone({ change, offered }));
  }

  const undo = useMemo(() => {
    if (!done) return null;
    return previewUndo(done.change, {
      snapshots: history.snapshots, unplaced: history.unplaced, expectedVersion: history.enrollment.version,
    }, done.change.requestId + ':undo');
  }, [done, history]);

  function retry() {
    if (sent) void send(sent, () => (sent.undo ? setUndone(true) : setDone({ change: sent.change, offered: sent.offered })));
  }

  const toggle = (id: string) => setPicked(prev => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const error = failure;
  const canApply = !saving && preview.ok && !!view && view.moved.length + view.unplaced.length > 0 && (!needsKeep || keepBacklog);

  return (
    <section aria-labelledby={uid + '-h'} aria-busy={saving} className="space-y-6 pb-6">
      <header className="flex min-h-11 items-center justify-between gap-3">
        <h2 id={uid + '-h'} className="font-serif text-2xl font-semibold text-foreground">Xếp bù</h2>
        <button
          type="button" onClick={onClose} aria-label="Đóng"
          className="inline-flex size-11 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </header>

      {done ? (
        <div className="space-y-4" role="status">
          <p className="rounded-xl border border-border bg-card px-4 py-4 text-foreground">
            {undone ? 'Đã hoàn tác.' : 'Đã xếp ' + done.change.moves.length + ' phần.'}
          </p>
          {error && <Notice error={error} onRetry={error.code === 'storage' && sent ? retry : undefined} />}
          <div className="flex flex-wrap gap-2">
            {!undone && undo?.ok && (
              <button
                type="button" disabled={saving}
                onClick={() => void send({ change: undo.value, offered: done.offered, undo: true }, () => setUndone(true))}
                className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}
              >
                Hoàn tác
              </button>
            )}
            <button type="button" onClick={onClose} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>Xong</button>
          </div>
        </div>
      ) : items.length === 0 ? (
        <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-foreground">Không có việc nào cần xếp bù.</p>
      ) : (
        <>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-muted-foreground">Việc cần xếp bù</legend>
            <ul className="space-y-2">
              {items.map(i => (
                <li key={i.work.id}>
                  <label className={cn(
                    'flex min-h-14 items-start gap-3 rounded-xl border border-border bg-card px-4 py-3',
                    i.locked && 'opacity-60',
                  )}>
                    <input
                      type="checkbox" checked={picked.has(i.work.id)} disabled={!!i.locked}
                      onChange={() => toggle(i.work.id)} className="mt-1 size-5 shrink-0 accent-primary"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-foreground">{i.work.title}</span>
                      <span className="block text-sm text-muted-foreground">
                        {(i.backlog ? 'Chưa có chỗ · gốc ' : 'Ngày ') + showDay(i.work.day) + ' · ' + i.left + ' phút'}
                      </span>
                      {i.locked && <span className="block text-sm text-muted-foreground">{LOCKED[i.locked]}</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-2 text-sm font-medium text-muted-foreground">
              <span>Ngày nhận</span>
              <select
                value={target} onChange={e => setTarget(e.target.value)}
                className="block min-h-11 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring"
              >
                <option value="">Gần nhất có chỗ</option>
                {futureDays.filter(d => !d.rest || useRest).map(d => (
                  <option key={d.day} value={d.day}>{showDay(d.day)}{d.rest ? ' · nghỉ' : ''}</option>
                ))}
              </select>
            </label>
            {futureDays.some(d => d.rest) && (
              <label className="flex min-h-11 items-center gap-3 self-end text-sm text-foreground">
                <input
                  type="checkbox" checked={useRest}
                  onChange={e => {
                    setUseRest(e.target.checked);
                    if (!e.target.checked) setTarget(t => (futureDays.find(d => d.day === t)?.rest ? '' : t));
                  }}
                  className="size-5 accent-primary"
                />
                Dùng ngày nghỉ
              </label>
            )}
          </div>

          {picked.size === 0 ? (
            <p className="text-sm text-muted-foreground">Chọn ít nhất một việc để xem trước.</p>
          ) : !preview.ok ? (
            <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-foreground">
              {preview.code === 'conflict' && preview.detail?.startsWith('running')
                ? 'Có việc đang học dở nên chưa dời được. Học tiếp hoặc bỏ chọn.'
                : FAILURE[preview.code]}
            </p>
          ) : view && (
            <div className="space-y-6">
              {view.moved.length > 0 && (
                <Group title="Chuyển sang ngày khác">
                  {view.moved.map(m => (
                    <Row key={m.workId} title={m.title} meta={showDay(m.from) + ' → ' + showDay(m.to as Day) + ' · ' + m.minutes + ' phút'} note={m.reason} />
                  ))}
                </Group>
              )}
              {view.unplaced.length > 0 && (
                <Group title="Chưa có chỗ">
                  {view.unplaced.map(m => <Row key={m.workId} title={m.title} meta={showDay(m.from) + ' · ' + m.minutes + ' phút'} note={m.reason} />)}
                </Group>
              )}
              {preview.value.warnings.length > 0 && (
                <ul className="space-y-2">
                  {preview.value.warnings.map(w => (
                    <li key={w} className="flex items-start gap-2 text-sm text-foreground">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              )}
              {needsKeep && (
                <label className="flex min-h-11 items-center gap-3 text-sm text-foreground">
                  <input type="checkbox" checked={keepBacklog} onChange={e => setKeepBacklog(e.target.checked)} className="size-5 accent-primary" />
                  Lưu phần chưa có chỗ vào danh sách cần xử lý
                </label>
              )}
              {view.moved.length + view.unplaced.length === 0 && <p className="text-sm text-muted-foreground">Chưa có chỗ nào để xếp thêm.</p>}
            </div>
          )}

          {error && <Notice error={error} onRetry={error.code === 'storage' && sent ? retry : undefined} />}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={onClose} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>Hủy</button>
            <button type="button" onClick={apply} disabled={!canApply} className={cn(buttonVariants({ size: 'quiz' }), 'px-6')}>
              {saving && <LoaderCircle className="animate-spin" aria-hidden="true" />}
              {saving ? 'Đang lưu' : 'Áp dụng'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function rowOrigin(preview: Result<ChangeSet>, workId: string): string | undefined {
  if (!preview.ok) return undefined;
  return [...preview.value.after.flatMap(s => s.work), ...preview.value.unplaced].find(w => w.id === workId)?.originId;
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <h3 className="text-lg font-semibold text-foreground">{title}</h3>
      <ul className="space-y-2">{children}</ul>
    </div>
  );
}

function Row({ title, meta, note }: { title: string; meta: string; note?: string }) {
  return (
    <li className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-border bg-card px-4 py-3">
      <span className="min-w-0 text-foreground">{title}</span>
      <span className="text-sm text-muted-foreground">{meta}</span>
      {note && <span className="basis-full text-sm text-muted-foreground">{note}</span>}
    </li>
  );
}

function Notice({ error, onRetry }: { error: Failure; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-foreground">
      <span className="min-w-0 flex-1">{FAILURE[error.code]}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>Thử lại</button>
      )}
    </div>
  );
}

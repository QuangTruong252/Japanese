'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { LoaderCircle, TriangleAlert, X } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Chip } from '@/components/PaperKit';
import { cn } from '@/lib/utils';
import type { BudgetPanelProps } from '@/components/roadmap/Provider';
import type { ChangeSet, Day, Failure, Snapshot } from '@/lib/roadmap-contract';
import { describeChange, previewMove, previewUndo } from '@/lib/roadmap-recovery';

const PRESETS = [15, 30, 60] as const;
const showDay = (day: Day) => day.slice(8) + '/' + day.slice(5, 7);

const FAILURE: Record<Failure['code'], string> = {
  conflict: 'Lịch vừa đổi ở nơi khác. Xem lại phương án rồi xác nhận lần nữa.',
  storage: 'Chưa lưu được. Dữ liệu cũ vẫn còn nguyên.',
  unavailable: 'Thiếu dữ liệu để dời việc.',
  invalid: 'Phương án này chưa hợp lệ. Chọn lại.',
};

type Applied = { change: ChangeSet; restDays: readonly Day[] };
// The exact plan the learner confirmed, kept so a retry can never send different content.
type Sent = { change: ChangeSet; key: string; undo: boolean; restDays: readonly Day[] };

/** Chọn thời gian còn lại, xem trước việc giữ, dời và chưa có chỗ, rồi mới ghi. */
export function BudgetPanel({
  day, snapshot, calendar, remainingMinutes, onApply, onClose, busy, error, empty,
}: BudgetPanelProps) {
  const uid = useId();
  const [preset, setPreset] = useState<number | 'custom'>(remainingMinutes <= 30 ? 15 : 30);
  const [custom, setCustom] = useState('45');
  const [target, setTarget] = useState('');
  const [useRest, setUseRest] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [done, setDone] = useState<Applied | null>(null);
  const [undone, setUndone] = useState(false);
  const attempt = useRef<{ base: string; sig: string; n: number } | null>(null);
  const lock = useRef(false);
  const [sent, setSent] = useState<Sent | null>(null);

  const minutes = preset === 'custom' ? Number(custom) : preset;
  const futureDays = useMemo(() => calendar.days
    .filter(d => d.template.day > day && d.template.day < calendar.exam)
    .map(d => ({ day: d.template.day, rest: d.template.rest })), [calendar, day]);
  const restDays = useMemo(() => (useRest ? futureDays.filter(d => d.rest).map(d => d.day) : []), [useRest, futureDays]);
  const options = useMemo(() => ({ to: target || undefined, restDays }), [target, restDays]);
  const key = calendar.requestId + '|' + calendar.expectedVersion + '|' + snapshot.daily.version;

  const preview = useMemo(
    () => previewMove(snapshot, calendar, minutes, options),
    [snapshot, calendar, minutes, options],
  );
  const view = useMemo(
    () => (preview.ok ? describeChange(preview.value, day, minutes, calendar.exam, snapshot) : null),
    [preview, day, minutes, calendar.exam, snapshot],
  );

  // Same inputs keep the request id so a retry after a storage failure replays safely.
  function requestFor(): string {
    const sig = JSON.stringify([minutes, target, restDays, snapshot.daily.version, calendar.expectedVersion]);
    const prev = attempt.current;
    if (!prev || prev.base !== calendar.requestId) attempt.current = { base: calendar.requestId, sig, n: 0 };
    else if (prev.sig !== sig) attempt.current = { base: prev.base, sig, n: prev.n + 1 };
    const n = attempt.current!.n;
    return n ? calendar.requestId + ':' + n : calendar.requestId;
  }

  async function send(change: ChangeSet, undo: boolean, rest: readonly Day[], after: () => void) {
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    setFailure(null);
    setSent({ change, key, undo, restDays: rest });
    try {
      const result = await onApply(change, rest);
      if (result.ok) { setSent(null); after(); }
      else {
        setFailure(result);
        if (result.code === 'conflict') { setBlocked(key); setSent(null); }
      }
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  function apply() {
    const checked = previewMove(snapshot, { ...calendar, requestId: requestFor() }, minutes, options);
    if (!checked.ok || !checked.value.moves.length) return setFailure(checked.ok ? { ok: false, code: 'invalid' } : checked);
    void send(checked.value, false, restDays, () => setDone({ change: checked.value, restDays }));
  }

  // Retry resends the confirmed plan as it was; any other change needs a new confirmation.
  function retry() {
    if (!sent || sent.key !== key) return;
    void send(sent.change, sent.undo, sent.restDays, () => (sent.undo ? setUndone(true) : setDone({ change: sent.change, restDays: sent.restDays })));
  }

  const undo = useMemo(() => {
    if (!done) return null;
    const snaps = [snapshot, ...calendar.days.flatMap(d => (d.snapshot ? [d.snapshot] : []))];
    const unique = [...new Map<string, Snapshot>(snaps.map(s => [s.daily.day, s])).values()];
    return previewUndo(done.change, { snapshots: unique, unplaced: calendar.unplaced, expectedVersion: calendar.expectedVersion }, done.change.requestId + ':undo');
  }, [done, snapshot, calendar]);

  const shown = failure ?? error;
  const pending = saving || busy;
  const locked = blocked === key;
  const invalidMinutes = !Number.isInteger(minutes) || minutes < 5 || minutes > 240;
  const canApply = !pending && !locked && !!view && view.moved.length + view.unplaced.length > 0;

  return (
    <section aria-labelledby={uid + '-h'} aria-busy={pending} className="space-y-6 pb-6">
      <header className="flex min-h-11 items-center justify-between gap-3">
        <h2 id={uid + '-h'} className="font-serif text-2xl font-semibold text-foreground">Ngày bận</h2>
        <button
          type="button" onClick={onClose} aria-label="Đóng"
          className="inline-flex size-11 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </header>

      {empty ? (
        <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-foreground">Hôm nay chưa có việc để dời.</p>
      ) : done ? (
        <div className="space-y-4" role="status">
          <p className="rounded-xl border border-border bg-card px-4 py-4 text-foreground">
            {undone ? 'Đã hoàn tác.' : 'Đã dời ' + done.change.moves.length + ' phần.'}
          </p>
          {shown && <Notice error={shown} />}
          <div className="flex flex-wrap gap-2">
            {!undone && undo?.ok && (
              <button
                type="button" disabled={pending}
                onClick={() => void send(sent?.undo && sent.key === key ? sent.change : undo.value, true, done.restDays, () => setUndone(true))}
                className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}
              >
                Hoàn tác
              </button>
            )}
            <button type="button" onClick={onClose} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>Xong</button>
          </div>
        </div>
      ) : (
        <>
          <div role="group" aria-labelledby={uid + '-t'} className="space-y-2">
            <p id={uid + '-t'} className="text-sm font-medium text-muted-foreground">Thời gian còn lại</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PRESETS.map(m => (
                <Chip key={m} pressed={preset === m} onClick={() => setPreset(m)} className="justify-center">{m} phút</Chip>
              ))}
              <Chip pressed={preset === 'custom'} onClick={() => setPreset('custom')} className="justify-center">Khác</Chip>
            </div>
            {preset === 'custom' && (
              <label className="flex items-center gap-3 text-sm text-foreground">
                <span>Số phút</span>
                <Input
                  type="number" inputMode="numeric" min={5} max={240} step={1} value={custom}
                  onChange={e => setCustom(e.target.value)} aria-invalid={invalidMinutes}
                  className="h-11 w-28 text-base"
                />
                <span className="text-muted-foreground">5–240</span>
              </label>
            )}
          </div>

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
                  onChange={e => { setUseRest(e.target.checked); if (!e.target.checked) setTarget(t => (futureDays.find(d => d.day === t)?.rest ? '' : t)); }}
                  className="size-5 accent-primary"
                />
                Dùng ngày nghỉ
              </label>
            )}
          </div>

          {!preview.ok ? (
            <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-foreground">
              {invalidMinutes ? 'Nhập từ 5 đến 240 phút.' : FAILURE[preview.code]}
            </p>
          ) : view && (
            <div className="space-y-6">
              <Group title="Hôm nay" meta={view.beforeMinutes + ' → ' + view.afterMinutes + ' phút'}>
                {view.kept.length === 0 && <li className="text-sm text-muted-foreground">Không còn việc</li>}
                {view.kept.map(k => <Row key={k.work.id} title={k.work.title} meta={k.left + ' phút'} />)}
              </Group>
              {view.moved.length > 0 && (
                <Group title="Chuyển sang ngày khác">
                  {view.moved.map(m => (
                    <Row
                      key={m.workId} title={m.title}
                      meta={showDay(m.from) + ' → ' + showDay(m.to as Day) + ' · ' + m.minutes + ' phút'} note={m.reason}
                    />
                  ))}
                </Group>
              )}
              {view.unplaced.length > 0 && (
                <Group title="Chưa có chỗ">
                  {view.unplaced.map(m => <Row key={m.workId} title={m.title} meta={showDay(m.from) + ' · ' + m.minutes + ' phút'} note={m.reason} />)}
                </Group>
              )}
              {(preview.value.warnings.length > 0 || view.over > 0) && (
                <ul className="space-y-2">
                  {preview.value.warnings.map(w => (
                    <li key={w} className="flex items-start gap-2 text-sm text-foreground">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              )}
              {view.moved.length + view.unplaced.length === 0 && <p className="text-sm text-muted-foreground">Không cần dời việc nào.</p>}
            </div>
          )}

          {shown && <Notice error={shown} onRetry={shown.code === 'storage' && sent && sent.key === key ? retry : undefined} />}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={onClose} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>Hủy</button>
            <button
              type="button" onClick={apply} disabled={!canApply}
              className={cn(buttonVariants({ size: 'quiz' }), 'px-6')}
            >
              {pending && <LoaderCircle className="animate-spin" aria-hidden="true" />}
              {pending ? 'Đang lưu' : 'Áp dụng'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function Group({ title, meta, children }: { title: string; meta?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-lg font-semibold text-foreground">{title}</h3>
        {meta && <span className="text-sm text-muted-foreground">{meta}</span>}
      </div>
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
      {onRetry && error.code === 'storage' && (
        <button type="button" onClick={onRetry} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>Thử lại</button>
      )}
    </div>
  );
}

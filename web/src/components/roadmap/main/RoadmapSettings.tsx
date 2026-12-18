'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Chip } from '@/components/PaperKit';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Day, Enrollment, Failure } from '@/lib/roadmap-contract';
import {
  ROUTES, changedSettings, choicesFor, draftErrors, examSlack, formatDay, noBreak, projectedEnd,
  type SettingKey,
} from '@/lib/roadmap-main';
import type { SettingsDraft, SettingsProps } from './types';
import { ErrorNotice, TopBar } from './shared';

export type SettingsScreenProps = SettingsProps & {
  /** Số tuần của lịch (4 chặng liền nhau), để tính ngày kết thúc dự kiến. */
  weeks: number;
  exam: Day;
  backHref?: string;
  /** Sau khi lưu xong thành công. Trước đăng ký, onSave chỉ cập nhật nháp nên cha tự điều hướng. */
  onSaved?: (enrollment: Enrollment) => void;
  /** Gọi khi gặp xung đột để cha đọc lại bản mới; nháp được giữ nguyên. */
  onReload?: () => void;
};

const UNIT: Record<SettingKey, string> = { dailyWordCap: 'từ', weekdayMinutes: 'phút', saturdayMinutes: 'phút' };
const LABEL: Record<SettingKey, string> = {
  dailyWordCap: 'Từ mới mỗi ngày', weekdayMinutes: 'Ngày thường', saturdayMinutes: 'Thứ Bảy',
};

function ChoiceGroup({
  name, value, error, disabled, onPick,
}: { name: SettingKey; value: number; error?: string; disabled: boolean; onPick: (n: number) => void }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id}>
      <h2 id={id} className="mb-2 text-base font-semibold text-foreground">{LABEL[name]}</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {choicesFor(name, value).map(n => (
          <Chip key={n} pressed={n === value} disabled={disabled} onClick={() => onPick(n)} className="w-full justify-center">
            {noBreak(n + ' ' + UNIT[name])}
          </Chip>
        ))}
      </div>
      {error && <p role="alert" className="mt-1 text-sm text-destructive">{error}</p>}
    </div>
  );
}

export function RoadmapSettings(props: SettingsScreenProps) {
  const { draft, onChange, onCancel, busy, error, weeks, exam, backHref = ROUTES.map } = props;
  const { enrollment } = props;
  const enrolled = enrollment !== null;
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  // Cùng nội dung và phiên bản thì thử lại phải mang cùng requestId để lưu lặp không nhân đôi.
  const request = useRef<{ key: string; id: string } | null>(null);
  // Khóa đồng bộ: state `saving` cập nhật muộn nên hai lần bấm sát nhau vẫn gửi hai yêu cầu.
  const sending = useRef(false);
  // Lệnh đã gửi cứ hoàn tất, nhưng màn đã rời thì không được điều hướng hay tải lại thay màn mới.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const startId = useId();
  const errors = draftErrors(draft, enrolled);
  const changes = enrollment ? changedSettings(enrollment, draft) : null;
  const ended = enrollment?.state === 'ended';
  const working = busy || saving;
  const frozen = working || ended;
  const set = (patch: Partial<SettingsDraft>) => onChange({ ...draft, ...patch });
  const canSave = !working && !ended && Object.keys(errors).length === 0 && (changes === null || Object.keys(changes).length > 0);

  async function save() {
    setFailure(null);
    if (props.enrollment === null) {
      props.onSave(draft);
      return;
    }
    if (sending.current) return;
    sending.current = true;
    const { id, version } = props.enrollment;
    const delta = changedSettings(props.enrollment, draft);
    const key = JSON.stringify([id, version, delta]);
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    setSaving(true);
    try {
      const result = await props.onSave(id, delta, version, request.current.id);
      if (!alive.current) return;
      if (result.ok) props.onSaved?.(result.value);
      else {
        setFailure(result);
        if (result.code === 'conflict') props.onReload?.();
      }
    } catch {
      if (alive.current) setFailure({ ok: false, code: 'storage' });
    } finally {
      sending.current = false;
      if (alive.current) setSaving(false);
    }
  }

  const slack = !enrolled && !errors.start ? examSlack(draft.start, exam, weeks) : 0;
  const shownError = failure ?? error;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-8 sm:px-6 lg:px-8">
      <TopBar href={backHref} label="Lộ trình" />
      <h1 className="pt-2 font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Cấu hình</h1>
      <div className="mt-6 max-w-xl space-y-8">
        <section>
          <h2 className="mb-2 text-base font-semibold text-foreground">Ngày bắt đầu</h2>
          {enrollment ? (
            <p className="flex min-h-11 items-center rounded-xl bg-secondary/70 px-4 tabular-nums">{formatDay(enrollment.start)}</p>
          ) : (
            <>
              <label htmlFor={startId} className="sr-only">Ngày bắt đầu, chọn thứ Hai</label>
              <input
                id={startId}
                type="date"
                value={draft.start}
                disabled={frozen}
                aria-invalid={!!errors.start}
                onChange={e => set({ start: e.target.value })}
                className="min-h-11 w-full rounded-xl border border-border bg-card px-4 text-base text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring"
              />
              {errors.start ? (
                <p role="alert" className="mt-1 text-sm text-destructive">{errors.start}</p>
              ) : (
                <dl className="mt-2 space-y-1 text-sm text-muted-foreground">
                  <div className="flex justify-between gap-3">
                    <dt>Kết thúc dự kiến</dt>
                    <dd className="tabular-nums">{formatDay(projectedEnd(draft.start, weeks))}</dd>
                  </div>
                  {slack !== 0 && (
                    <div className="flex justify-between gap-3 text-foreground">
                      <dt>{slack > 0 ? 'Dư so với ngày thi' : 'Thiếu so với ngày thi'}</dt>
                      <dd>{noBreak(Math.abs(slack) + ' ngày')}</dd>
                    </div>
                  )}
                </dl>
              )}
            </>
          )}
        </section>

        {(['dailyWordCap', 'weekdayMinutes', 'saturdayMinutes'] as const).map(key => (
          <ChoiceGroup
            key={key}
            name={key}
            value={draft[key]}
            error={errors[key]}
            disabled={frozen}
            onPick={n => set({ [key]: n })}
          />
        ))}

        {enrollment && !ended && (
          <section>
            <h2 className="mb-2 text-base font-semibold text-foreground">Lộ trình</h2>
            <Chip pressed={draft.state === 'paused'} disabled={frozen} onClick={() => set({ state: draft.state === 'paused' ? 'active' : 'paused' })}>
              {draft.state === 'paused' ? 'Đang tạm dừng' : 'Tạm dừng'}
            </Chip>
          </section>
        )}
        {ended && <p className="text-muted-foreground">Lộ trình đã kết thúc, không đổi được cấu hình.</p>}

        {shownError && <ErrorNotice error={shownError} />}

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onCancel} disabled={saving} className={cn(buttonVariants({ variant: 'outline', size: 'quiz' }), 'flex-1')}>
            Hủy
          </button>
          <button type="button" onClick={save} disabled={!canSave} className={cn(buttonVariants({ size: 'quiz' }), 'flex-1')}>
            {saving ? 'Đang lưu' : shownError?.code === 'storage' ? 'Thử lại' : 'Lưu'}
          </button>
        </div>
      </div>
    </div>
  );
}

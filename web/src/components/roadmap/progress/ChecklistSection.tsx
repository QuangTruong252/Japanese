'use client';

import { Check, Circle, RotateCcw } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Criterion, CriterionResult } from '@/lib/roadmap-contract';
import {
  CRITERIA, counts, isComplete, isMeasured, reviewItems, type ChecklistState,
} from '@/lib/roadmap-progress-checklist';
import { percent } from '@/lib/roadmap-progress';

const OPTIONS: { status: CriterionResult['status']; label: string; icon: typeof Check }[] = [
  { status: 'unchecked', label: 'Chưa kiểm', icon: Circle },
  { status: 'passed', label: 'Đạt', icon: Check },
  { status: 'review', label: 'Cần ôn', icon: RotateCcw },
];

export type ChecklistSectionProps = {
  state: ChecklistState;
  locked: boolean;
  onStatus: (id: Criterion, status: CriterionResult['status']) => void;
  onNote: (id: Criterion, note: string) => void;
  onConfirm: () => void;
};

function Row({ item, locked, onStatus, onNote }: { item: CriterionResult } & Pick<ChecklistSectionProps, 'locked' | 'onStatus' | 'onNote'>) {
  const meta = CRITERIA.find(c => c.id === item.id)!;
  const measured = isMeasured(item) && item.recall;
  return (
    <li className="rounded-xl border border-border bg-card p-4">
      <div role="group" aria-labelledby={'crit-' + item.id} className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 id={'crit-' + item.id} className="text-base font-semibold text-foreground">{meta.label}</h3>
          <span className="text-sm text-muted-foreground">{measured ? 'Máy chấm' : 'Tự đánh giá'}</span>
        </div>
        <p className="text-sm text-muted-foreground">{meta.hint}</p>
        {measured ? (
          <p className="flex min-h-11 items-center gap-2 text-base text-foreground">
            {item.status === 'passed' ? <Check className="size-5 text-success" aria-hidden="true" /> : <RotateCcw className="size-5 text-warning" aria-hidden="true" />}
            <span className="tabular-nums">{item.recall!.correct + '/' + item.recall!.total + ' · ' + percent(item.recall!.correct, item.recall!.total) + '%'}</span>
            <span>{item.status === 'passed' ? 'Đạt' : 'Cần ôn'}</span>
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {OPTIONS.map(({ status, label, icon: Icon }) => (
              <label key={status} className="relative block">
                <input
                  type="radio"
                  name={'status-' + item.id}
                  className="peer sr-only"
                  checked={item.status === status}
                  disabled={locked}
                  onChange={() => onStatus(item.id, status)}
                />
                <span className="flex min-h-11 items-center justify-center gap-1 rounded-lg border border-border bg-background px-1 text-sm font-medium text-foreground transition-colors peer-checked:border-primary peer-checked:bg-accent peer-checked:text-primary peer-focus-visible:ring-3 peer-focus-visible:ring-ring peer-disabled:opacity-60">
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  {label}
                </span>
              </label>
            ))}
          </div>
        )}
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring">
            {item.note ? 'Ghi chú · có' : 'Ghi chú'}
          </summary>
          <textarea
            aria-label={'Ghi chú ' + meta.label}
            rows={2}
            maxLength={500}
            value={item.note}
            disabled={locked}
            onChange={e => onNote(item.id, e.target.value)}
            className="w-full resize-y rounded-lg border border-border bg-background px-3 py-2 text-base text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-60"
          />
        </details>
      </div>
    </li>
  );
}

export function ChecklistSection({ state, locked, onStatus, onNote, onConfirm }: ChecklistSectionProps) {
  const { checked } = counts(state.items);
  const complete = isComplete(state.items);
  const review = reviewItems(state.items);
  return (
    <section aria-labelledby="checklist-title" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="checklist-title" className="text-lg font-semibold text-foreground">Tự đánh giá</h2>
        <span className="text-sm text-muted-foreground tabular-nums">{'Đã kiểm ' + checked + '/' + state.items.length}</span>
      </div>
      <ul className="space-y-2">
        {state.items.map(item => <Row key={item.id} item={item} locked={locked} onStatus={onStatus} onNote={onNote} />)}
      </ul>
      {complete && (
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          <h3 className="text-base font-semibold text-foreground">Cần củng cố</h3>
          {review.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {review.map(i => (
                <li key={i.id} className="rounded-full bg-accent px-3 py-1 text-sm text-accent-foreground">
                  {CRITERIA.find(c => c.id === i.id)!.label}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Không có mục cần ôn.</p>}
          {state.confirmed ? (
            <p className="flex min-h-11 items-center gap-2 text-base text-foreground">
              <Check className="size-5 text-success" aria-hidden="true" />
              Đã xác nhận
            </p>
          ) : (
            <button
              type="button"
              disabled={locked}
              onClick={onConfirm}
              className={cn(buttonVariants({ size: 'quiz' }), 'w-full')}
            >
              {review.length > 0 ? 'Xác nhận củng cố' : 'Không có mục cần ôn'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

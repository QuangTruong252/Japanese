'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Day } from '@/lib/roadmap-contract';
import { noBreak } from '@/lib/roadmap-main';
import type { Week0Task } from '@/lib/week0';
import { foreignDraft, loadPool, ownDraft, resumeHref, startPractice, taskQuestions } from '@/lib/week0-launch';
import { readWeek0, updateWeek0 } from '@/lib/week0-storage';
import { StatusMark, rowBox } from '@/components/roadmap/main/shared';
import { WEEK0_LESSONS, taskTitle } from './use-week0';

const vocabHref = (t: Week0Task) => `/hoc/${t.lesson}/tu-vung?chon=${t.targetIds.join(',')}`;

/**
 * Danh sách việc ôn theo kết quả. Học từ mở màn từ vựng với đúng các từ cần ôn; ngữ pháp, đọc kanji và kiểm tra lại mở phiên
 * luyện; nghe hiểu mở Bài tập của bài và người học tự xác nhận. Việc đã xong chỉ hiện trạng thái.
 */
export function Week0Tasks({ tasks, done, today }: { tasks: readonly Week0Task[]; done: ReadonlyMap<string, Day>; today: Day }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Week0Task | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function open(task: Week0Task, replace: boolean) {
    if (busy) return;
    setError(null);
    const launched = readWeek0().launches[task.id];
    // Phiên của chính việc này còn dở thì mở tiếp, không dựng lại.
    if (launched && ownDraft(launched)) { router.push(resumeHref()); return; }
    if (!replace && foreignDraft()) { setConflict(task); return; }
    setConflict(null);
    setBusy(task.id);
    try {
      const pool = await loadPool(task.kind === 'recheck' ? WEEK0_LESSONS : [task.lesson]);
      const questions = taskQuestions(task, pool);
      if (questions.length === 0) throw new Error('empty');
      const sessionId = crypto.randomUUID();
      if (!startPractice({ sessionId, questions, source: 'tuan-0' }) ||
        !updateWeek0(s => ({ ...s, launches: { ...s.launches, [task.id]: sessionId } }))) throw new Error('storage');
      router.push(resumeHref());
    } catch (e) {
      setError(e instanceof Error && e.message === 'empty' ? 'Bài này chưa có câu phù hợp.' : 'Chưa mở được phiên. Thử lại.');
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2">
      <ul className="space-y-2">
        {tasks.map(task => {
          const finished = done.has(task.id);
          const body = (
            <>
              <StatusMark status={finished ? 'done' : 'pending'} />
              <span className="min-w-0 flex-1 font-medium text-foreground">{taskTitle(task)}</span>
              <span className="text-sm text-muted-foreground tabular-nums">
                {busy === task.id ? 'Đang mở' : noBreak(task.minutes + ' phút')}
              </span>
            </>
          );
          if (finished) return <li key={task.id}><p className={cn(rowBox, 'items-center')}>{body}</p></li>;
          if (task.kind === 'vocab') {
            return <li key={task.id}><Link href={vocabHref(task)} className={cn(rowBox, 'items-center hover:bg-muted/60')}>{body}</Link></li>;
          }
          if (task.kind === 'listening') {
            return (
              <li key={task.id} className="flex items-stretch gap-2">
                <Link href={`/hoc/${task.lesson}/bai-tap`} className={cn(rowBox, 'items-center hover:bg-muted/60')}>{body}</Link>
                <button
                  type="button"
                  onClick={() => updateWeek0(s => ({ ...s, manual: { ...s.manual, [task.id]: today } }))}
                  className={cn(buttonVariants({ variant: 'outline' }), 'min-h-14 shrink-0 px-3')}
                >
                  Đã xong
                </button>
              </li>
            );
          }
          return (
            <li key={task.id}>
              <button type="button" disabled={!!busy} onClick={() => void open(task, false)} className={cn(rowBox, 'items-center hover:bg-muted/60')}>
                {body}
              </button>
            </li>
          );
        })}
      </ul>
      {conflict && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border border-border bg-card px-4 py-3 text-sm">
          <span className="min-w-0 flex-1">Bạn đang có một phiên luyện dở.</span>
          <span className="flex gap-2">
            <button type="button" onClick={() => setConflict(null)} className={cn(buttonVariants({ variant: 'ghost' }), 'min-h-11 px-4')}>Hủy</button>
            <button type="button" onClick={() => void open(conflict, true)} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>
              Bỏ phiên dở
            </button>
          </span>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">✕ {error}</p>}
    </div>
  );
}

'use client';

import Link from 'next/link';
import { ListRow } from '@/components/PaperKit';
import type { Day } from '@/lib/roadmap-contract';
import { dayInZone } from '@/lib/roadmap-integration';
import { formatDM, noBreak } from '@/lib/roadmap-main';
import { todayPlan } from '@/lib/week0';
import { WEEK0_HREF } from '@/lib/week0-storage';
import { Week0Tasks } from './Week0Tasks';
import { useWeek0, useWeek0Done } from './use-week0';

/** Hôm nay trước ngày bắt đầu lộ trình: lối vào bài kiểm tra, hoặc việc Tuần 0 của hôm nay. */
export function Week0Today({ today, start, zone }: { today: Day; start: Day; zone: string }) {
  const state = useWeek0();
  const done = useWeek0Done(state, zone);
  const { result } = state;
  if (!result) {
    return <ListRow href={WEEK0_HREF} title="Kiểm tra bài 1–12" detail={state.test ? 'Đang làm' : 'Trước khi vào bài 13'} />;
  }
  if (!done || state.tasks.length === 0) return null;
  const plan = todayPlan({ tasks: state.tasks, doneOn: done, today, start, testedOn: dayInZone(new Date(result.completedAt), zone) });
  if (plan.status === 'over') return null;
  if (plan.status === 'upcoming') {
    return <ListRow href={WEEK0_HREF} title="Tuần 0" detail={noBreak('Bắt đầu ' + formatDM(plan.from) + ' · ' + state.tasks.length + ' việc')} />;
  }
  return (
    <section aria-labelledby="week0-today">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="week0-today" className="text-lg font-semibold text-foreground">
          Tuần 0 <span className="tabular-nums text-muted-foreground">{noBreak('ngày ' + plan.day + '/' + plan.days)}</span>
        </h2>
        <Link
          href={WEEK0_HREF}
          className="inline-flex min-h-11 items-center rounded-full bg-secondary px-4 text-sm font-medium text-secondary-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
        >
          Kết quả
        </Link>
      </div>
      <Week0Tasks tasks={plan.tasks} done={done} today={today} />
    </section>
  );
}

/** Dòng trên màn đăng ký: kiểm tra bài 1–12 là tùy chọn, có kết quả thì hiện số từ cần ôn. */
export function Week0Entry() {
  const { test, result } = useWeek0();
  const detail = result ? noBreak('Cần ôn ' + result.weakWords.length + ' từ') : test ? 'Đang làm' : 'Tùy chọn';
  return <ListRow href={WEEK0_HREF} title="Kiểm tra bài 1–12" detail={detail} />;
}

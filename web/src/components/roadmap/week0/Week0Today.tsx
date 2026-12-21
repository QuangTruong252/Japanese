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

/**
 * Hàng đợi ôn theo kết quả bài kiểm tra bài 1–14. Không phải việc của lộ trình: người học làm tới đâu hay tới đó,
 * nên nó nằm ngoài danh sách "Việc hôm nay" và không tính vào tiến độ tuần.
 */
export function Week0Today({ today, start, zone, testInList = false }: { today: Day; start: Day; zone: string; testInList?: boolean }) {
  const state = useWeek0();
  const done = useWeek0Done(state, zone);
  const { result } = state;
  if (!result) {
    if (testInList) return null;
    const detail = state.test
      ? (state.test.lastLesson ? 'Đang làm' : 'Đang làm đề cũ bài 1–12')
      : today < start ? 'Làm được ngay, hoặc vào sáng ' + formatDM(start) : 'Làm một mạch khoảng 35 phút';
    return <ListRow href={WEEK0_HREF} title="Kiểm tra bài 1–14" detail={noBreak(detail)} />;
  }
  if (!done) return null;
  const testedOn = dayInZone(new Date(result.completedAt), zone);
  // Kết quả làm trước ngày bắt đầu coi là xong; chỉ nhắc nhẹ là có thể làm lại.
  const tested = (
    <ListRow
      href={WEEK0_HREF} title="Kiểm tra bài 1–14"
      detail={noBreak('Đã kiểm tra ngày ' + formatDM(testedOn) + (testedOn < start && today <= start ? ' · làm lại ' + formatDM(start) + ' nếu muốn' : ''))}
    />
  );
  if (state.tasks.length === 0) return tested;
  const plan = todayPlan({ tasks: state.tasks, doneOn: done, today, start, testedOn });
  if (plan.status === 'over') return null;
  if (plan.status === 'upcoming') {
    return (
      <div className="space-y-2">
        {tested}
        <ListRow href={WEEK0_HREF} title="Ôn theo kết quả" detail={noBreak('Bắt đầu ' + formatDM(plan.from) + ' · ' + state.tasks.length + ' việc')} />
      </div>
    );
  }
  return (
    <section aria-labelledby="week0-today">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="week0-today" className="text-lg font-semibold text-foreground">
          Ôn theo kết quả <span className="tabular-nums text-muted-foreground">{noBreak('ngày ' + plan.day + '/' + plan.days)}</span>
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

/** Dòng trên màn đăng ký: kiểm tra bài 1–14 là tùy chọn, có kết quả thì hiện số từ cần ôn. */
export function Week0Entry() {
  const { test, result } = useWeek0();
  const detail = test && !test.lastLesson
    ? (result ? 'Kết quả cũ bài 1–12 · Làm lại để kiểm tra đủ 14 bài' : 'Đang làm đề cũ bài 1–12')
    : result ? noBreak('Cần ôn ' + result.weakWords.length + ' từ') : test ? 'Đang làm' : 'Làm được ngay, hoặc vào sáng T2 đầu tuần 1';
  return <ListRow href={WEEK0_HREF} title="Kiểm tra bài 1–14" detail={detail} />;
}

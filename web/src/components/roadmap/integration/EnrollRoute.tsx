'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { RoadmapEnroll } from '@/components/roadmap/main/RoadmapEnroll';
import { BlockSkeleton, ErrorNotice, TopBar } from '@/components/roadmap/main/shared';
import { useRoadmap, type SettingsDraft } from '@/components/roadmap/Provider';
import { useRoadmapEnv } from '@/components/roadmap/Root';
import type { EnrollConfig, Failure } from '@/lib/roadmap-contract';
import { clearDraft, loadDraft, saveDraft } from '@/lib/roadmap-integration';
import { defaultDraft, type EnrollJoin } from '@/lib/roadmap-main';
import { draftStorage } from './storage';
import { Week0Entry } from '@/components/roadmap/week0/Week0Today';

/** /lo-trinh/bat-dau: xem thử tuần 1 và xác nhận. Chỉ lần xác nhận mới ghi. */
export function EnrollRoute() {
  const env = useRoadmapEnv();
  const { plan, today } = env;
  const rm = useRoadmap(today);
  const store = rm.actions;
  const [draft] = useState<SettingsDraft>(() => loadDraft(draftStorage(env.preview), defaultDraft(plan.start)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Failure | null>(null);
  // Cùng một lần đăng ký giữ nguyên mã qua các lần thử lại, nếu không lỗi lưu có thể tạo hai lộ trình.
  const ids = useRef<{ enrollmentId: string; requestId: string } | null>(null);
  const sending = useRef(false);

  if (rm.status === 'loading') return <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8"><BlockSkeleton /></div>;
  if (rm.status === 'error') {
    return <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8"><ErrorNotice error={rm.error} onRetry={rm.reload} /></div>;
  }
  if (rm.enrollment) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-4 px-4 pb-8 sm:px-6 lg:px-8">
        <TopBar href="/lo-trinh" label="Lộ trình" />
        <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-base">
          Bạn đang theo một lộ trình trên máy này. Đổi giờ học trong Cấu hình.
        </p>
        <Link href="/lo-trinh/cau-hinh" className="inline-flex min-h-11 items-center rounded-full bg-secondary px-4 text-sm font-medium">
          Mở cấu hình
        </Link>
      </div>
    );
  }

  async function confirm(chosen: SettingsDraft, join: EnrollJoin) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    ids.current ??= { enrollmentId: crypto.randomUUID(), requestId: crypto.randomUUID() };
    const config: EnrollConfig = {
      ...ids.current, expectedVersion: 0,
      planId: plan.planId, revision: plan.revision, zone: plan.zone, start: chosen.start, exam: plan.exam,
      tentative: plan.tentative, dailyWordCap: chosen.dailyWordCap, weekdayMinutes: chosen.weekdayMinutes,
      saturdayMinutes: chosen.saturdayMinutes,
      ...(join.mode === 'current' ? { joinedOn: join.joinedOn, learnedThroughLesson: join.learnedThroughLesson } : {}),
    };
    const result = await store.enroll(config);
    sending.current = false;
    setBusy(false);
    if (!result.ok) { setError(result); return; }
    clearDraft(draftStorage(env.preview));
    env.go('/');
  }

  return (
    <RoadmapEnroll
      plan={plan}
      today={today}
      draft={draft}
      busy={busy}
      error={error}
      onEditSettings={() => { saveDraft(draftStorage(env.preview), draft); env.go('/lo-trinh/cau-hinh'); }}
      onConfirm={(chosen, join) => void confirm(chosen, join)}
      backHref={env.hrefOf('/lo-trinh')}
      extra={env.preview ? undefined : <Week0Entry />}
    />
  );
}

'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { RoadmapMap } from '@/components/roadmap/main/RoadmapMap';
import { WeekScreen } from '@/components/roadmap/main/WeekView';
import { BlockSkeleton, ErrorNotice, TopBar } from '@/components/roadmap/main/shared';
import { useRoadmap } from '@/components/roadmap/Provider';
import { ManualRecovery } from '@/components/roadmap/recovery/ManualRecovery';
import { useRoadmapEnv } from '@/components/roadmap/Root';
import type { Day, PhaseId } from '@/lib/roadmap-contract';
import {
  planShift, resolveMapQuery, shiftWeek, snapshotMap, waitingByDay,
} from '@/lib/roadmap-integration';
import { addDays, phaseOfWeek } from '@/lib/roadmap-main';
import { weekOf } from '@/lib/roadmap-progress';
import { weekScope } from '@/lib/roadmap-weekly-write';
import { expandedKeyOf, findScenario, previewAllowed } from '@/lib/roadmap-preview-catalog';
import { useCalendar, useHistory } from './hooks';
import { WorkRoute } from './WorkRoute';

const EXPANDED_KEY = 'maipace.roadmap.expanded';
/** Bản thử giữ chặng mở riêng theo tình huống để không ghi đè trạng thái của bản thật. */
function expandedKey() {
  const id = new URLSearchParams(window.location.search).get('scenario');
  return previewAllowed() && id && findScenario(id) ? expandedKeyOf(id) : EXPANDED_KEY;
}
const PHASES: readonly PhaseId[] = ['n5', 'n4a', 'n4b', 'practice'];

function readExpanded(): PhaseId | null {
  try {
    const v = window.sessionStorage.getItem(expandedKey());
    return PHASES.includes(v as PhaseId) ? (v as PhaseId) : null;
  } catch { return null; }
}
function writeExpanded(phase: PhaseId | null) {
  try {
    if (phase) window.sessionStorage.setItem(expandedKey(), phase);
    else window.sessionStorage.removeItem(expandedKey());
  } catch { /* Chỉ mất việc nhớ chặng đang mở. */ }
}

function Notice({ text }: { text: string }) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 pb-8 sm:px-6 lg:px-8">
      <TopBar href="/lo-trinh" label="Lộ trình" />
      <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-base">{text}</p>
      <Link href="/" className="inline-flex min-h-11 items-center rounded-full bg-secondary px-4 text-sm font-medium">Về hôm nay</Link>
    </div>
  );
}

/** /lo-trinh: bản đồ, hoặc lịch tuần (?tuan, ?ngay), hoặc chi tiết việc (?work). */
export function MapRoute() {
  const env = useRoadmapEnv();
  const { plan, today } = env;
  const params = useSearchParams();
  const rm = useRoadmap(today);
  const enrollment = rm.status === 'ready' || rm.status === 'empty' ? rm.enrollment : null;
  const hist = useHistory(rm.actions, enrollment?.id ?? null);
  const [expanded, setExpanded] = useState<PhaseId | null>(readExpanded);
  // Ngày mở panel Xếp bù (null: đóng).
  const [recoverDay, setRecoverDay] = useState<Day | null>(null);
  const calendar = useCalendar(enrollment, hist.history);

  const shift = planShift(plan, enrollment);
  const view = resolveMapQuery(
    { tuan: params.get('tuan'), ngay: params.get('ngay'), work: params.get('work') }, plan, shift,
  );
  // Chỉ sửa URL khi đã biết lần tham gia (lịch dịch khác lịch mẫu) và khi URL hiện hành thật sự khác.
  const known = rm.status === 'ready' || rm.status === 'empty';
  const canonical = known && view.kind === 'week' && !view.canonical &&
    (params.get('tuan') !== String(view.week) || params.get('ngay') !== view.day)
    ? '/lo-trinh?tuan=' + view.week + '&ngay=' + view.day : null;
  useEffect(() => { if (canonical) env.go(canonical, 'replace'); }, [canonical, env]);

  const currentWeek = useMemo(
    () => (enrollment && enrollment.state !== 'ended' ? weekOf(enrollment, today) : null), [enrollment, today],
  );

  if (rm.status === 'loading') return <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8"><BlockSkeleton /></div>;
  if (rm.status === 'error') {
    return <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8"><ErrorNotice error={rm.error} onRetry={rm.reload} /></div>;
  }

  if (view.kind === 'work') return <WorkRoute key={view.id} id={view.id} />;
  if (view.kind === 'outside') return <Notice text={view.reason} />;

  if (recoverDay && enrollment && hist.history && calendar) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-4 sm:px-6">
        <ManualRecovery
          calendar={calendar} history={hist.history} initialDay={recoverDay}
          onApply={async (change, offered) => {
            const r = await env.applyMove(rm.actions, change, offered);
            if (r.ok) { hist.reload(); rm.reload(); }
            return r;
          }}
          onClose={() => setRecoverDay(null)}
        />
      </div>
    );
  }

  if (view.kind === 'week') {
    const week = shiftWeek(plan.weeks[view.week - 1], shift);
    return (
      <WeekScreen
        week={week}
        weeks={plan.weeks.length}
        day={view.day}
        today={enrollment ? today : null}
        snapshots={snapshotMap(hist.history)}
        waiting={waitingByDay(hist.history)}
        loading={!!enrollment && hist.status === 'loading'}
        error={hist.error}
        onRetry={hist.reload}
        onSelectDay={day => { env.go('/lo-trinh?tuan=' + week.week + '&ngay=' + day, 'replace'); }}
        onRecover={enrollment?.state === 'active' && hist.history ? setRecoverDay : undefined}
        // Tuần trước khi tham gia hoặc chưa đến không có lối vào tổng kết.
        onAssess={enrollment && rm.panels?.progress && weekScope(enrollment, week.week, env.now) === 'ok'
          ? () => { env.go('/lo-trinh/tuan/' + week.week + '/tong-ket'); } : undefined}
        backHref={env.hrefOf('/lo-trinh')}
      />
    );
  }

  const phases = plan.phases;
  const current = currentWeek ? phaseOfWeek(phases, currentWeek)?.id ?? null : null;
  const targetWeek = Object.fromEntries(
    phases.map(p => [p.id, p.id === current && currentWeek ? currentWeek : p.weeks[0]]),
  ) as Record<PhaseId, number>;
  return (
    <>
      {!enrollment && (
        <div className="mx-auto w-full max-w-5xl px-4 pt-3 sm:px-6 lg:px-8">
          <Link
            href="/lo-trinh/bat-dau"
            className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground"
          >
            Bắt đầu lộ trình
          </Link>
        </div>
      )}
      <RoadmapMap
        phases={phases}
        paused={enrollment?.state === 'paused'}
        current={current}
        expanded={expanded}
        currentWeek={currentWeek}
        targetWeek={targetWeek}
        milestones={shift ? plan.milestones.map(m => ({ ...m, date: addDays(m.date, shift) })) : plan.milestones}
        exam={enrollment?.exam ?? plan.exam}
        tentative={enrollment?.tentative ?? plan.tentative}
        onExpand={phase => { setExpanded(phase); writeExpanded(phase); }}
        onWeek={(_, week) => { env.go('/lo-trinh?tuan=' + week); }}
      />
    </>
  );
}

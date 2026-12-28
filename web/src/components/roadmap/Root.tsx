'use client';

import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import { RoadmapProvider, type RoadmapPanels, type RoadmapServices } from '@/components/roadmap/Provider';
import { BudgetPanel } from '@/components/roadmap/recovery/BudgetPanel';
import { ProgressPanel } from '@/components/roadmap/progress/ProgressPanel';
import { BlockSkeleton, ErrorNotice } from '@/components/roadmap/main/shared';
import { readRoadmapDrafts } from '@/lib/roadmap-bridge-drafts';
import type {
  Calendar, Catalog, ChangeSet, Day, Enrollment, Failure, History, Inputs, Launch, Plan, Result, RoadmapEngines,
  RoadmapStore, SessionDraft, Snapshot,
} from '@/lib/roadmap-contract';
import { createComposeDay } from '@/lib/roadmap-daily';
import { buildInputs, dayInZone } from '@/lib/roadmap-integration';
import { applyMove, createSourcesCache, readAppReads } from '@/lib/roadmap-integration-data';
import { validateMove } from '@/lib/roadmap-recovery';
import { createRoadmapStore, type DexieRoadmapStore } from '@/lib/roadmap-store';
import { selectDue } from '@/lib/roadmap-study';
import { loadSettings } from '@/lib/settings';

export type RoadmapEnv = {
  plan: Plan;
  catalog: Catalog;
  today: Day;
  now: string;
  /** Đọc dữ liệu học thật (hoặc dữ liệu mẫu của bản thử) và dựng đầu vào lập ngày. */
  readInputs: (enrollment: Enrollment, history: History | null, now: Date) => Promise<Result<Inputs>>;
  readDrafts: (enrollmentId: string) => SessionDraft[];
  /** Điều hướng trong app; bản thử gắn tình huống và chặn đích chưa cách ly. Trả false khi bị chặn. */
  go: (href: string, how?: 'push' | 'replace') => boolean;
  /** Link hiển thị cho người dùng (bản thử có thêm tình huống). */
  hrefOf: (href: string) => string;
  /**
   * Ghi thay đổi học bù. Thật: store riêng cho lần ghi, kiểm trong transaction bằng lịch dựng lại lúc ghi.
   * Thử: kiểm bằng lịch sử của store giả rồi ghi vào store giả.
   */
  applyMove: (store: RoadmapStore, change: ChangeSet, offered: Calendar) => Promise<Result<Snapshot[]>>;
  /** Nạp lại nguồn lịch và học liệu sau lỗi tải. */
  retrySources: () => void;
  preview: boolean;
  /** Bản thử mở sẵn panel theo link. */
  initialPanel: string | null;
  failNextWrite?: () => void;
};

const EnvContext = createContext<RoadmapEnv | null>(null);
export const RoadmapEnvProvider = EnvContext.Provider;
export function useRoadmapEnv(): RoadmapEnv {
  const env = useContext(EnvContext);
  if (!env) throw new Error('useRoadmapEnv requires RoadmapRoot');
  return env;
}

// ---- Engines dùng chung cho store thật và bản thử ----

// Không có lịch ở đây: lịch kiểm là của từng lần ghi (applyMove), không dùng chung giữa các lần.
export const roadmapEngines: Pick<RoadmapEngines, 'composeDay' | 'validateMove'> = {
  composeDay: createComposeDay(selectDue),
  validateMove: (history, change) => validateMove(history, change),
};
export const roadmapPanels: RoadmapPanels = { budget: BudgetPanel, progress: ProgressPanel };

let store: DexieRoadmapStore | null = null;
/** Một store cho cả phiên trang để mọi màn nhận cùng tín hiệu thay đổi. */
export const getRoadmapStore = (): DexieRoadmapStore => (store ??= createRoadmapStore(roadmapEngines));

// ---- Nguồn lịch và học liệu ----

type Sources = { plan: Plan; catalog: Catalog };
const sourcesCache = createSourcesCache<Sources>(() => import('@/lib/roadmap-plan-data').then(m => m.loadRoadmapSources()));

type SourcesState = { status: 'loading' } | { status: 'error'; error: Failure } | ({ status: 'ready' } & Sources);
export function useSources(): { state: SourcesState; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [slot, setSlot] = useState<{ attempt: number; result: Result<Sources> } | null>(null);
  useEffect(() => {
    let live = true;
    sourcesCache.get().then(result => { if (live) setSlot({ attempt, result }); });
    return () => { live = false; };
  }, [attempt]);
  const retry = useCallback(() => { sourcesCache.reset(); setAttempt(n => n + 1); }, []);
  const state: SourcesState = !slot || slot.attempt !== attempt ? { status: 'loading' }
    : slot.result.ok ? { status: 'ready', ...slot.result.value } : { status: 'error', error: slot.result };
  return { state, retry };
}

/** Ngày hiện tại theo múi giờ của lịch; đọc lại khi quay lại tab và qua nửa đêm. */
export function useClock(zone: string): { now: Date; today: Day } {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // Mọi nơi dùng `now` chỉ cần ngày; đổi object mỗi 20 giây sẽ dựng lại env và lịch 48 tuần vô ích.
    const tick = () => setNow(prev => {
      const next = new Date();
      return dayInZone(next, zone) === dayInZone(prev, zone) ? prev : next;
    });
    const timer = window.setInterval(tick, 20_000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [zone]);
  return { now, today: dayInZone(now, zone) };
}

export function SourcesGate({ state, retry, children }: {
  state: SourcesState; retry: () => void; children: (sources: Sources) => ReactNode;
}) {
  if (state.status === 'loading') return <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8"><BlockSkeleton /></div>;
  if (state.status === 'error') {
    return <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8"><ErrorNotice error={state.error} onRetry={retry} /></div>;
  }
  return <>{children({ plan: state.plan, catalog: state.catalog })}</>;
}

/** Ngữ cảnh thật: store Dexie, nguồn lịch, đồng hồ, điều hướng của router. */
export function RoadmapRoot({ children }: { children: ReactNode }) {
  const { state, retry } = useSources();
  return <SourcesGate state={state} retry={retry}>{sources => <Ready {...sources} retry={retry}>{children}</Ready>}</SourcesGate>;
}

function Ready({ plan, catalog, retry, children }: Sources & { retry: () => void; children: ReactNode }) {
  const router = useRouter();
  const { now, today } = useClock(plan.zone);
  const nowIso = now.toISOString();
  const roadmapStore = getRoadmapStore();

  const env = useMemo<RoadmapEnv>(() => ({
    plan, catalog, today, now: nowIso, preview: false, initialPanel: null, retrySources: retry,
    // Một mốc `now` cho cả lượt đọc và `Inputs.now`, nên hai nửa của lần lập ngày không thể thuộc hai ngày khác nhau.
    readInputs: async (enrollment, history, at) => {
      const settings = loadSettings();
      const reads = await readAppReads({
        now: at, zone: enrollment.zone, reviewBatchSize: settings.reviewBatchSize, dailyNewLimit: settings.dailyNewLimit,
      });
      if (!reads.ok) return reads;
      return buildInputs({
        enrollment, plan, catalog, history, today: dayInZone(at, enrollment.zone), now: at.toISOString(), reads: reads.value,
        drafts: readRoadmapDrafts(enrollment.id),
      });
    },
    readDrafts: readRoadmapDrafts,
    applyMove: (_store, change, offered) => applyMove({ change, offered, plan, readDrafts: readRoadmapDrafts }),
    go: (href, how = 'push') => {
      // Chỉ đổi query của trang đang mở (chọn ngày trong tuần) thì không hỏi server, để mất mạng không phải tải lại trang.
      if (how === 'replace' && new URL(href, window.location.href).pathname === window.location.pathname) {
        window.history.replaceState(null, '', href);
      } else router[how](href);
      return true;
    },
    hrefOf: href => href,
  }), [plan, catalog, today, nowIso, router, retry]);

  const services = useMemo<RoadmapServices>(() => ({
    store: roadmapStore,
    launch: async (launch: Launch) => { router.push(launch.href); return { ok: true as const, value: undefined }; },
    panels: roadmapPanels,
  }), [roadmapStore, router]);

  return (
    <RoadmapProvider {...services}>
      <EnvContext.Provider value={env}>{children}</EnvContext.Provider>
    </RoadmapProvider>
  );
}

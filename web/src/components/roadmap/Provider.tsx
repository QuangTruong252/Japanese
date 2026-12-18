'use client';

import {
  createContext, useContext, useMemo, useSyncExternalStore,
  type ComponentType, type ReactNode,
} from 'react';
import { dayReader, serverSnapshot } from '@/lib/roadmap-reader';
export type { RoadmapState } from '@/lib/roadmap-reader';
import type {
  Assessment, Calendar, ChangeSet, Day, Enrollment, Failure, History, Launch, Milestone,
  PhaseId, Plan, Progress, RoadmapStore, Settings, Snapshot, StoreResult,
} from '@/lib/roadmap-contract';

export type MapProps = {
  phases: Plan['phases'];
  paused: boolean;
  current: PhaseId | null;
  expanded: PhaseId | null;
  currentWeek: number | null;
  targetWeek: Record<PhaseId, number>;
  milestones: readonly Milestone[];
  exam: Day;
  tentative: boolean;
  onExpand: (phase: PhaseId | null) => void;
  onWeek: (phase: PhaseId, week: number) => void;
};
export type SettingsDraft = Settings & { start: Day; state: 'active' | 'paused' };
export type PanelState = { empty: boolean; busy: boolean; error: Failure | null };
export type SettingsProps = PanelState & {
  draft: SettingsDraft;
  onChange: (draft: SettingsDraft) => void;
  onCancel: () => void;
} & (
  // Before enrollment, saving only edits the parent draft, including start.
  | { enrollment: null; onSave: (draft: SettingsDraft) => void }
  | { enrollment: Enrollment; onSave: RoadmapStore['updateSettings'] }
);
export type PanelProps = PanelState & { day: Day; onClose: () => void };
export type BudgetPanelProps = PanelProps & {
  snapshot: Snapshot; calendar: Calendar; remainingMinutes: number;
  /** `restDays`: ngày nghỉ người học đã đồng ý mở cho lần xác nhận này; ngày nghỉ khác luôn đóng. */
  onApply: (change: ChangeSet, restDays?: readonly Day[]) => StoreResult<Snapshot[]>;
};
export type ProgressPanelProps = PanelProps & {
  history: History; progress: Progress; week: number;
  onSave: RoadmapStore['saveAssessment'];
};
export type ExamPanelProps = PanelProps & {
  examId: string; workIds: string[]; attempts: Assessment[];
  milestone: Milestone | null; onSave: RoadmapStore['saveAssessment'];
};
export type RoadmapPanels = {
  budget?: ComponentType<BudgetPanelProps>;
  progress?: ComponentType<ProgressPanelProps>;
  exam?: ComponentType<ExamPanelProps>;
};
export type RoadmapServices = {
  store: RoadmapStore;
  launch?: (launch: Launch) => StoreResult<void>;
  panels?: RoadmapPanels;
};
const Context = createContext<RoadmapServices | null>(null);

export function RoadmapProvider({ store, launch, panels, children }: RoadmapServices & { children: ReactNode }) {
  const value = useMemo(() => ({ store, launch, panels }), [store, launch, panels]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useRoadmap(day: Day) {
  const services = useContext(Context);
  if (!services) throw new Error('useRoadmap requires RoadmapProvider');
  const { store, launch, panels } = services;
  const reader = useMemo(() => dayReader(store, day), [store, day]);
  const state = useSyncExternalStore(reader.subscribe, reader.read, serverSnapshot);
  return { ...state, actions: store, reload: reader.reload, launch, panels };
}

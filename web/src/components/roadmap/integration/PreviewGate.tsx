'use client';

import { useMemo, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import PreviewRoot, { type PreviewContext } from '@/components/roadmap/preview/PreviewRoot';
import {
  RoadmapEnvProvider, SourcesGate, roadmapEngines, roadmapPanels, useSources, type RoadmapEnv,
} from '@/components/roadmap/Root';
import type { Plan } from '@/lib/roadmap-contract';
import { calendarForWrite } from '@/lib/roadmap-integration';
import { validateMove } from '@/lib/roadmap-recovery';
import type { QueryInput } from '@/lib/roadmap-preview-catalog';

function PreviewEnv({ ctx, plan, children }: { ctx: PreviewContext; plan: Plan; children: ReactNode }) {
  const router = useRouter();
  const { session, today, now, inputs, panel } = ctx;
  const env = useMemo<RoadmapEnv>(() => ({
    plan, catalog: inputs.catalog, today, now, preview: true, initialPanel: panel, retrySources: () => {},
    // Dữ liệu mẫu của tình huống, không đọc dữ liệu học thật.
    readInputs: async enrollment => ({ ok: true, value: { ...inputs, enrollment } }),
    readDrafts: () => [],
    // Store giả không nhận bộ kiểm theo lần ghi: kiểm trước bằng lịch sử vừa đọc rồi mới ghi.
    applyMove: async (store, change, offered) => {
      const history = await store.history(change.enrollmentId);
      if (!history.ok) return history;
      const calendar = calendarForWrite({ offered, history: history.value, plan, change, now: new Date(now), drafts: [] });
      if (!calendar.ok) return calendar;
      const checked = validateMove(history.value, change, calendar.value);
      return checked.ok ? store.apply(change) : checked;
    },
    go: (href, how = 'push') => {
      const scoped = session.href(href);
      if (scoped === null) return false;
      (how === 'replace' ? router.replace : router.push)(scoped);
      return true;
    },
    hrefOf: href => session.href(href) ?? href,
    failNextWrite: session.failNextWrite,
  }), [plan, inputs, today, now, panel, session, router]);
  return <RoadmapEnvProvider value={env}>{children}</RoadmapEnvProvider>;
}

/** Bọc màn Lộ trình bằng store giả có cách ly. Chỉ nạp qua dynamic import ngoài production. */
export default function PreviewGate({ params, children }: { params: QueryInput; children: ReactNode }) {
  const { state, retry } = useSources();
  return (
    <SourcesGate state={state} retry={retry}>
      {({ plan }) => (
        <PreviewRoot params={params} engines={roadmapEngines} panels={roadmapPanels}>
          {ctx => <PreviewEnv ctx={ctx} plan={plan}>{children}</PreviewEnv>}
        </PreviewRoot>
      )}
    </SourcesGate>
  );
}

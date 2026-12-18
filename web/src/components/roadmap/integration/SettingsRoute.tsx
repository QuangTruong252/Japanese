'use client';

import { useState } from 'react';
import { RoadmapSettings } from '@/components/roadmap/main/RoadmapSettings';
import { BlockSkeleton, ErrorNotice } from '@/components/roadmap/main/shared';
import { useRoadmap, type SettingsDraft } from '@/components/roadmap/Provider';
import { useRoadmapEnv } from '@/components/roadmap/Root';
import type { Enrollment, RoadmapStore } from '@/lib/roadmap-contract';
import { loadDraft, saveDraft } from '@/lib/roadmap-integration';
import { defaultDraft, draftFromEnrollment, totalWeeks } from '@/lib/roadmap-main';
import { draftStorage } from './storage';

/** /lo-trinh/cau-hinh: trước đăng ký chỉ sửa nháp; sau đăng ký lưu qua updateSettings. */
export function SettingsRoute() {
  const env = useRoadmapEnv();
  const rm = useRoadmap(env.today);
  if (rm.status === 'loading') return <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6"><BlockSkeleton rows={2} /></div>;
  if (rm.status === 'error') {
    return <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6"><ErrorNotice error={rm.error} onRetry={rm.reload} /></div>;
  }
  return <Form enrollment={rm.enrollment} reload={rm.reload} update={rm.actions.updateSettings.bind(rm.actions)} />;
}

function Form({ enrollment, reload, update }: {
  enrollment: Enrollment | null; reload: () => void; update: RoadmapStore['updateSettings'];
}) {
  const env = useRoadmapEnv();
  const { plan } = env;
  const [draft, setDraft] = useState<SettingsDraft>(() => enrollment ? draftFromEnrollment(enrollment)
    : loadDraft(draftStorage(env.preview), defaultDraft(plan.start)));
  const common = {
    draft, onChange: setDraft, busy: false, empty: false, error: null,
    weeks: totalWeeks(plan.phases), exam: enrollment?.exam ?? plan.exam, backHref: env.hrefOf('/lo-trinh'),
    onReload: reload,
  };
  if (!enrollment) {
    return (
      <RoadmapSettings
        {...common}
        enrollment={null}
        onCancel={() => env.go('/lo-trinh/bat-dau')}
        onSave={chosen => { saveDraft(draftStorage(env.preview), chosen); env.go('/lo-trinh/bat-dau'); }}
      />
    );
  }
  return (
    <RoadmapSettings
      {...common}
      enrollment={enrollment}
      onCancel={() => { env.go('/lo-trinh'); }}
      onSave={update}
      onSaved={() => env.go('/lo-trinh')}
    />
  );
}

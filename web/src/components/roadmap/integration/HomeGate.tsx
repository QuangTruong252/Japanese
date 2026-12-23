'use client';

import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight } from 'lucide-react';
import { useRoadmapEnv } from '@/components/roadmap/Root';
import { BlockSkeleton } from '@/components/roadmap/main/shared';
import { db } from '@/lib/db';
import { clockFor } from '@/lib/roadmap-main';
import { previewAllowed } from '@/lib/roadmap-preview-catalog';
import type { TodayBlockProps } from '@/components/roadmap/main/TodayBlock';
import { RoadmapScreen } from './Screen';
import { TodayRoute } from './TodayRoute';

export function greetingFor(now: Date): string {
  const hour = now.getHours();
  return hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
}

/** Nằm trong RoadmapScreen để link Lộ trình đi qua `hrefOf` (bản thử giữ scenario, kể cả mở tab mới). */
function HomeHeader() {
  const { hrefOf, preview, now } = useRoadmapEnv();
  return (
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{greetingFor(clockFor(preview, now)())}</h1>
      <nav aria-label="Lộ trình và tiến độ" className="flex items-center gap-1">
        <Link href={hrefOf('/lo-trinh')} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring">
          Lộ trình <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </nav>
    </header>
  );
}

type HomeProps = { legacy: ReactNode; freeStudy: ReactNode; frame: TodayBlockProps['frame'] };

function Gate({ legacy, freeStudy, frame }: HomeProps) {
  const params = useSearchParams();
  const preview = previewAllowed() && params.has('scenario');
  // Bản thử không đọc dữ liệu thật và không dựng phần học tự do (đọc bài đang học, nháp thật, link ngoài phạm vi).
  // Chỉ đếm hàng đăng ký, không nạp lịch hay học liệu: người chưa tham gia không trả thêm gì.
  const enrolled = useLiveQuery(() => (preview ? Promise.resolve(1) : db.roadmapEnrollments.count()), [preview], undefined);
  if (!preview) {
    if (enrolled === undefined) return <HomeSkeleton />;
    if (enrolled === 0) return <>{legacy}</>;
  }
  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-12 pt-3 sm:px-6 lg:px-8">
      <RoadmapScreen><HomeHeader /><div className="mt-4"><TodayRoute freeStudy={preview ? null : freeStudy} frame={preview ? undefined : frame} /></div></RoadmapScreen>
    </main>
  );
}

function HomeSkeleton() {
  return <main className="mx-auto w-full max-w-5xl px-4 pb-12 pt-3 sm:px-6 lg:px-8"><BlockSkeleton /></main>;
}

/** Trang chủ: luồng cũ khi chưa đăng ký Lộ trình, việc kế tiếp của lộ trình khi đã đăng ký hoặc đang xem thử. */
export function HomeGate(props: HomeProps) {
  return <Suspense fallback={<HomeSkeleton />}><Gate {...props} /></Suspense>;
}

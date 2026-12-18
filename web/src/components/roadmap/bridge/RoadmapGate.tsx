'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { SessionNotice, SessionSkeleton } from '@/components/practice/SessionFrame';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  describeGateFailure, roadmapBridge, type Admission, type Expect, type RoadmapBridge,
} from '@/lib/roadmap-bridge';
import { workQuery } from '@/lib/roadmap-bridge-session';
import type { Failure } from '@/lib/roadmap-contract';

export { workQuery };
import { cn } from '@/lib/utils';

export type Gate =
  | { status: 'none' }
  | { status: 'loading' }
  | { status: 'error'; failure: Failure }
  | { status: 'ready'; admission: Admission; bridge: RoadmapBridge };

/**
 * Kiểm việc Lộ trình trước khi runner thường được ghi. Không có workId thì trả `none` và runner
 * giữ nguyên hành vi tự do. Trạng thái gắn với khóa (workId + loại) nên đổi link không để lại kết quả cũ.
 */
export function useRoadmapGate(workId: string | null, expect: Expect): { gate: Gate; retry: () => void } {
  const lesson = expect.mode === 'vocab' ? expect.lesson : 0;
  const key = workId === null ? null : `${workId}|${expect.mode}|${lesson}`;
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{ key: string; attempt: number; gate: Gate } | null>(null);

  useEffect(() => {
    if (workId === null || !key) return;
    let cancelled = false;
    const bridge = roadmapBridge();
    const wanted: Expect = lesson ? { mode: 'vocab', lesson } : { mode: 'due' };
    void bridge.open(workId, wanted).then((result) => {
      if (cancelled) return;
      setSettled({
        key, attempt,
        gate: result.ok ? { status: 'ready', admission: result.value, bridge } : { status: 'error', failure: result },
      });
    });
    return () => { cancelled = true; };
  }, [workId, key, lesson, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  if (!key) return { gate: { status: 'none' }, retry };
  if (!settled || settled.key !== key || settled.attempt !== attempt) return { gate: { status: 'loading' }, retry };
  return { gate: settled.gate, retry };
}

export function RoadmapLoading() {
  return <SessionSkeleton />;
}

/** Link sai hoặc đã cũ: nói rõ lý do, không mở phiên mặc định, luôn có lối về Hôm nay. */
export function RoadmapBlocked({ failure, onRetry, onDiscardDraft }: {
  failure: Failure; onRetry: () => void; onDiscardDraft?: () => void;
}) {
  const retryable = failure.code === 'storage' || failure.detail === 'catalog';
  return (
    <SessionNotice message={describeGateFailure(failure)}>
      {retryable && (
        <Button size="quiz" className="w-full font-semibold" onClick={onRetry}>Thử lại</Button>
      )}
      {failure.detail === 'draft' && onDiscardDraft && (
        <Button size="quiz" variant="outline" className="w-full" onClick={onDiscardDraft}>
          Bỏ nháp cũ và làm lại
        </Button>
      )}
      <Link href="/" className={cn(buttonVariants({ size: 'quiz', variant: retryable ? 'ghost' : 'default' }), 'w-full font-semibold')}>
        Về Hôm nay
        <ArrowRight aria-hidden="true" />
      </Link>
    </SessionNotice>
  );
}

/** Có nháp tự do đang dở: để người học chọn, không ghi đè nháp nào khi chưa quyết định. */
export function FreeDraftChoice({ freeHref, onContinue }: { freeHref: string; onContinue: () => void }) {
  return (
    <SessionNotice message="Bạn đang có một phiên tự do làm dở. Làm việc của Lộ trình sẽ không xóa phiên đó.">
      <Button size="quiz" className="w-full font-semibold" onClick={onContinue}>Làm việc của Lộ trình</Button>
      <Link href={freeHref} className={cn(buttonVariants({ size: 'quiz', variant: 'outline' }), 'w-full')}>
        Tiếp tục phiên tự do
      </Link>
      <Link href="/" className={cn(buttonVariants({ size: 'quiz', variant: 'ghost' }), 'w-full')}>
        Về Hôm nay
      </Link>
    </SessionNotice>
  );
}

/** Hiện sau khi kết quả đã ghi; việc kế hay nghỉ do Hôm nay quyết định, không tự chuyển. */
export function RoadmapReturn({ remaining }: { remaining: number }) {
  return (
    <div role="status" className="mx-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-3 px-4 py-3">
      <p className="text-sm text-muted-foreground">
        {remaining > 0
          ? `Đã ghi vào Lộ trình. Còn ${remaining} mục chưa hỏi được trong việc này.`
          : 'Đã ghi vào Lộ trình.'}
      </p>
      <Link href="/" className={cn(buttonVariants({ size: 'quiz' }), 'font-semibold')}>
        Về Hôm nay
        <ArrowRight aria-hidden="true" />
      </Link>
    </div>
  );
}

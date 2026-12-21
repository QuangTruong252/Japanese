'use client';

import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, Check, Undo2 } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { describeGateFailure, roadmapBridge } from '@/lib/roadmap-bridge';
import {
  assignedKanji, createLinkedBridge, type LinkedAdmission, type LinkedBridge, type LinkedConfirmation,
} from '@/lib/roadmap-bridge-linked';
import type { Failure, Work } from '@/lib/roadmap-contract';
import { CHECKPOINT_PART, LESSON_SET_PARTS, partScoresSince, workParts } from '@/lib/lesson-set-core';
import { loadLessonSetRecords } from '@/lib/lesson-set-store';
import { cn } from '@/lib/utils';
import { RoadmapBlocked, RoadmapLoading, workQuery } from './RoadmapGate';

export type KanjiNote = { hanviet?: string; meaning?: string };

type Gate =
  | { status: 'loading' }
  | { status: 'error'; failure: Failure }
  | { status: 'ready'; admission: LinkedAdmission; bridge: LinkedBridge };

let shared: LinkedBridge | null = null;
const linkedBridge = () => (shared ??= createLinkedBridge({ store: roadmapBridge().store }));

/**
 * Mở việc theo `?work`. Trạng thái gắn với khóa (việc + bài + trang) để đổi link không giữ kết quả cũ.
 * Không có work thì không làm gì: trang tự do chạy y như trước.
 */
function useLinkedGate(workId: string | null, lesson: number, path: string) {
  const key = workId === null ? null : `${workId}|${lesson}|${path}`;
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{ key: string; attempt: number; gate: Gate } | null>(null);

  useEffect(() => {
    if (workId === null || !key) return;
    let cancelled = false;
    const bridge = linkedBridge();
    void bridge.open(workId, { lesson, path }).then((result) => {
      if (cancelled) return;
      setSettled({
        key, attempt,
        gate: result.ok ? { status: 'ready', admission: result.value, bridge } : { status: 'error', failure: result },
      });
    });
    return () => { cancelled = true; };
  }, [workId, key, lesson, path, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  if (!key) return { gate: null, retry };
  if (!settled || settled.key !== key || settled.attempt !== attempt) return { gate: { status: 'loading' } as Gate, retry };
  return { gate: settled.gate, retry };
}

function KanjiAssigned({ chars, notes }: { chars: string[]; notes: Record<string, KanjiNote> }) {
  if (!chars.length) return null;
  return (
    <div>
      <p className="text-sm font-semibold text-foreground">Chữ Kanji được giao hôm nay ({chars.length} chữ)</p>
      <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
        {chars.map((c) => {
          const note = notes[c];
          return (
            <li key={c} className="flex min-w-0 flex-col items-center rounded-xl border border-border bg-background px-2 py-2 text-center">
              <span lang="ja" className="jp-display text-3xl font-bold leading-tight text-foreground">{c}</span>
              {note?.hanviet && <span className="text-xs font-semibold uppercase tracking-wide text-primary">{note.hanviet}</span>}
              {note?.meaning && <span className="w-full truncate text-xs text-muted-foreground">{note.meaning}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const CONFIRM_HELP: Record<string, string> = {
  kanji: 'Đọc và tập các chữ Kanji trên rồi tự xác nhận. Ứng dụng chưa có kết quả máy cho phần này.',
  grammar: 'Đọc các mẫu câu của bài rồi tự xác nhận. Ứng dụng chưa có kết quả máy cho phần này.',
  listening: 'Nghe và đọc hội thoại rồi tự xác nhận. Ứng dụng chưa có kết quả máy cho phần này.',
  exercise: 'Làm bài tập như thường. Điểm từng phần hiện ở trên để bạn đối chiếu, nhưng Lộ trình chưa tự ghi nhận, nên hãy tự xác nhận khi xong.',
};

const DONE_PARTS = [...LESSON_SET_PARTS.map((p) => p.part), CHECKPOINT_PART] as const;
const DONE_TITLES: Record<string, string> = {
  ...Object.fromEntries(LESSON_SET_PARTS.map((p) => [p.part, p.title])),
  [CHECKPOINT_PART]: 'Kiểm tra chốt bài',
};

/**
 * Điểm các phần ứng với việc, chỉ tính bài làm từ đầu ngày được giao (việc không nêu phần thì mọi phần),
 * để không hiện "Đã làm" khi chưa làm. Chỉ để đối chiếu trước khi tự xác nhận.
 */
function useDoneParts(work: Work, enabled: boolean): string | null {
  const [found, setFound] = useState<{ key: string; text: string } | null>(null);
  const { lesson, templateId, day } = work;
  const key = `${lesson}|${templateId}|${day}`;
  useEffect(() => {
    if (!enabled || lesson === null) return;
    let cancelled = false;
    void loadLessonSetRecords(lesson).then((r) => {
      if (cancelled || !r.value) return;
      const [y, m, d] = day.split('-').map(Number);
      const since = new Date(y, m - 1, d).getTime();
      const done = partScoresSince(lesson, workParts(templateId) ?? DONE_PARTS, r.value, since)
        .map(({ part, score }) => `${DONE_TITLES[part]} ${score.correct}/${score.total}`);
      setFound(done.length ? { key, text: `Đã làm: ${done.join(' · ')}` } : null);
    });
    return () => { cancelled = true; };
  }, [lesson, templateId, day, enabled, key]);
  // Kết quả của việc khác (đổi bài hay ngày) không được hiện lại.
  return enabled && found?.key === key ? found.text : null;
}

function LinkedWorkPanel({ gate, notes }: { gate: Extract<Gate, { status: 'ready' }>; notes: Record<string, KanjiNote> }) {
  const { admission, bridge } = gate;
  const [work, setWork] = useState<Work>(admission.work);
  const [last, setLast] = useState<LinkedConfirmation | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const run = async (task: () => Promise<{ ok: true } | Failure>) => {
    setBusy(true);
    setMessage(null);
    const result = await task();
    if (!alive.current) return;
    setBusy(false);
    if (!result.ok) setMessage(result.code === 'conflict' ? 'Việc này vừa thay đổi. Hãy quay về Hôm nay rồi mở lại.' : describeGateFailure(result));
  };

  const confirm = () => run(async () => {
    const saved = await bridge.confirm(admission, work);
    if (!saved.ok) return saved;
    setWork(saved.value.work);
    setLast(saved.value);
    return { ok: true as const };
  });
  const undo = () => run(async () => {
    if (!last) return { ok: true as const };
    const saved = await bridge.undo(admission, work, last);
    if (!saved.ok) return saved;
    setWork(saved.value);
    setLast(null);
    return { ok: true as const };
  });

  const kind = admission.work.kind;
  const doneParts = useDoneParts(admission.work, kind === 'exercise');
  const confirmed = last !== null;
  return (
    <section aria-label="Việc của Lộ trình" className="mb-4 space-y-3 rounded-2xl border border-border bg-card p-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Việc của Lộ trình</p>
        <h2 className="mt-1 font-serif text-lg font-semibold text-foreground">{admission.work.title}</h2>
      </div>
      {kind === 'kanji' && <KanjiAssigned chars={assignedKanji(admission.remaining)} notes={notes} />}
      {confirmed ? (
        <div role="status" className="space-y-3">
          <p className="text-sm text-foreground">Đã tự xác nhận vào Lộ trình. Mục này ghi là bạn tự xác nhận, không phải kết quả máy.</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/" className={cn(buttonVariants({ size: 'quiz' }), 'font-semibold')}>
              Về Hôm nay
              <ArrowRight aria-hidden="true" />
            </Link>
            <Button size="quiz" variant="outline" onClick={undo} disabled={busy}>
              <Undo2 aria-hidden="true" />
              Hoàn tác
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {doneParts && <p className="text-sm font-semibold text-foreground">{doneParts}</p>}
          <p className="text-sm text-muted-foreground">{CONFIRM_HELP[kind] ?? 'Học xong thì tự xác nhận. Ứng dụng chưa có kết quả máy cho phần này.'}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="quiz" className="font-semibold" onClick={confirm} disabled={busy}>
              <Check aria-hidden="true" />
              Tôi đã học xong
            </Button>
            <Link href="/" className={cn(buttonVariants({ size: 'quiz', variant: 'ghost' }))}>Về Hôm nay</Link>
          </div>
        </div>
      )}
      {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
    </section>
  );
}

function LinkedNotice({ failure, onRetry }: { failure: Failure; onRetry: () => void }) {
  const retryable = failure.code === 'storage' || failure.detail === 'catalog';
  return (
    <section role="alert" className="mb-4 space-y-3 rounded-2xl border border-border bg-card p-4">
      <p className="text-sm text-foreground">{describeGateFailure(failure)}</p>
      <div className="flex flex-wrap gap-2">
        {retryable && <Button size="quiz" onClick={onRetry}>Thử lại</Button>}
        <Link href="/" className={cn(buttonVariants({ size: 'quiz', variant: retryable ? 'ghost' : 'default' }), 'font-semibold')}>
          Về Hôm nay
          <ArrowRight aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

/**
 * Cổng của trang học có link Lộ trình. Không có ?work thì chỉ render children (luồng tự do giữ nguyên).
 * Có work: kiểm trước; `block` quyết định link sai thay trang bằng lời giải thích (bài tập có ghi kết quả)
 * hay chỉ hiện thẻ báo phía trên nội dung đọc (trang bài học không ghi gì).
 */
export function LinkedWorkEntry(props: {
  lesson: number; path: string; kanji?: Record<string, KanjiNote>; block?: boolean; children?: ReactNode;
}) {
  return (
    <Suspense fallback={props.block ? <RoadmapLoading /> : props.children}>
      <LinkedWorkGate {...props} />
    </Suspense>
  );
}

function LinkedWorkGate({ lesson, path, kanji = {}, block = false, children }: {
  lesson: number; path: string; kanji?: Record<string, KanjiNote>; block?: boolean; children?: ReactNode;
}) {
  const workId = workQuery(useSearchParams());
  const { gate, retry } = useLinkedGate(workId, lesson, path);

  if (!gate) return <>{children}</>;
  if (gate.status === 'loading') return block ? <RoadmapLoading /> : <>{children}</>;
  if (gate.status === 'error') {
    return block
      ? <RoadmapBlocked failure={gate.failure} onRetry={retry} />
      : (
        <>
          <LinkedNotice failure={gate.failure} onRetry={retry} />
          {children}
        </>
      );
  }
  return (
    <>
      <LinkedWorkPanel key={gate.admission.work.id} gate={gate} notes={kanji} />
      {children}
    </>
  );
}

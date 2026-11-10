'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, Check, Headphones, X } from 'lucide-react';
import { Accent, TornCard } from '@/components/PaperKit';
import { ComprehensionResults } from '@/components/comprehension/ComprehensionResults';
import { CorrectAnswerText, ListenControls, NumberAnswer, OptionChoices, TranscriptCard, useComprehensionLines } from '@/components/comprehension/ComprehensionParts';
import { SessionShell } from '@/components/practice/SessionFrame';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { comprehensionItem, isComprehensionCorrect } from '@/lib/comprehension';
import { comprehensionBackHref, createFreeComprehensionSession, createLessonComprehensionSession, isComprehensionSessionOutdated, type ComprehensionSession } from '@/lib/comprehension-session';
import { startComprehension, updateComprehension } from '@/lib/comprehension-store';
import { comprehensionInstruction } from '@/lib/comprehension-view';
import { db } from '@/lib/db';
import { stopClip } from '@/lib/audio-clip';
import { cn } from '@/lib/utils';
import type { ComprehensionItem } from '@/types/drills';

export function ComprehensionRunner({ id }: { id: string }) {
  const result = useLiveQuery(async () => {
    try { return { id, session: await db.comprehensionSessions.get(id), error: '' }; }
    catch { return { id, session: undefined, error: 'Không đọc được phiên nghe hiểu. Hãy tải lại trang.' }; }
  }, [id]);
  return (
    <SessionShell>
      {!result || result.id !== id ? <Skeleton className="mt-16 h-80 w-full rounded-xl" /> : !result.session ? (
        <div className="my-auto flex flex-col gap-6 text-center">
          <p role="alert">{result.error || 'Không tìm thấy phiên nghe hiểu'}</p>
          <Link href="/hoc" className={buttonVariants({ size: 'quiz' })}>Về danh sách bài</Link>
        </div>
      ) : result.session.completedAt ? <ComprehensionResults session={result.session} />
        : isComprehensionSessionOutdated(result.session) ? <RenewSession key={id} session={result.session} />
        : <SessionView key={id} session={result.session} />}
    </SessionShell>
  );
}

/** Phiên dở từ bản dữ liệu cũ không mở lại được (mục/đáp án có thể đã đổi): thay bằng phiên mới của cùng bài. */
function RenewSession({ session }: { session: ComprehensionSession }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  const lesson = session.lessonSet?.lesson;
  const backHref = comprehensionBackHref(session);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    startComprehension(lesson ? createLessonComprehensionSession(lesson) : createFreeComprehensionSession(session.scope!, session.items.length))
      .then((next) => router.replace(`/luyen-tap/nghe-hieu/phien?id=${encodeURIComponent(next.id)}`))
      .catch(() => setFailed(true));
  }, [lesson, session, router]);
  return failed ? (
    <div className="my-auto flex flex-col gap-6 text-center">
      <p role="alert">Bài nghe này đã được cập nhật nhưng chưa mở được phiên mới. Hãy thử lại từ {lesson ? `Bài tập bài ${lesson}` : 'trang Nghe hiểu'}.</p>
      <Link href={backHref} className={buttonVariants({ size: 'quiz' })}>{lesson ? `Về Bài tập bài ${lesson}` : 'Về Nghe hiểu'}</Link>
    </div>
  ) : <Skeleton className="mt-16 h-80 w-full rounded-xl" />;
}

function SessionView({ session }: { session: ComprehensionSession }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const total = session.items.length;
  const backHref = comprehensionBackHref(session);
  // Rời trang: dừng âm thanh đang phát.
  useEffect(() => stopClip, []);

  const run = useCallback(async (action: Parameters<typeof updateComprehension>[2]) => {
    if (busy) return;
    setBusy(true);
    try {
      await updateComprehension(session.id, session.index, action);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [busy, session.id, session.index]);

  return (
    <>
      <div role="group" aria-label="Phiên nghe hiểu" className="flex h-16 shrink-0 items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 rounded-full border border-border bg-secondary text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={() => router.push(backHref)}
          aria-label="Thoát phiên nghe hiểu"
        >
          <X className="size-5" aria-hidden="true" />
        </Button>
        <div
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={session.index + 1}
          aria-valuetext={`Câu ${session.index + 1} trên ${total}`}
          className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full origin-left bg-primary transition-transform duration-250 ease-smooth-out" style={{ transform: `scaleX(${session.answers.length / total})` }} />
        </div>
        <span className="shrink-0 text-sm font-semibold tabular-nums text-muted-foreground">{session.index + 1}/{total}</span>
      </div>
      <Question key={`${session.id}:${session.index}`} session={session} busy={busy} run={run} />
      {failed && (
        <p role="alert" className="flex shrink-0 items-center gap-2 pb-3 text-sm text-destructive">
          <X className="size-4 shrink-0" aria-hidden="true" />Chưa lưu được. Giữ trang này mở và thử lại.
        </p>
      )}
    </>
  );
}

type Run = (action: { type: 'answer'; choice: string } | { type: 'next' }) => Promise<void>;

function Question({ session, busy, run }: { session: ComprehensionSession; busy: boolean; run: Run }) {
  const item = comprehensionItem(session.items[session.index]!);
  return item
    ? <QuestionBody session={session} item={item} busy={busy} run={run} />
    : <p role="alert" className="my-auto text-center">Không tìm thấy mục nghe hiểu này.</p>;
}

function QuestionBody({ session, item, busy, run }: { session: ComprehensionSession; item: ComprehensionItem; busy: boolean; run: Run }) {
  const answer = session.answers[session.index];
  const nextButton = useRef<HTMLButtonElement>(null);
  const { lines, failed } = useComprehensionLines(item);
  const heading = useRef<HTMLHeadingElement>(null);
  // Câu mới: đưa focus lên đề bài để người dùng bàn phím không bị rơi về đầu trang khi nút "Câu tiếp" biến mất.
  useEffect(() => { heading.current?.focus(); }, []);
  // Sau khi trả lời: focus nút tiếp, thử lại khi nút hết bị khóa vì đang lưu.
  const answered = !!answer;
  useEffect(() => {
    if (answered && !busy) nextButton.current?.focus();
  }, [answered, busy]);

  const last = session.index === session.items.length - 1;
  const correct = answer ? isComprehensionCorrect(item, answer.choice) : false;
  const choose = (choice: string) => { if (!answer) void run({ type: 'answer', choice }); };

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-2 scroll-fade">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 pb-4 md:max-w-[760px]">
          <div className="relative flex flex-col gap-2 pr-24 pt-1">
            <Accent kind="sprig-right" className="-top-3 right-0 block w-24" />
            {/* Cả khối chừa chỗ bên phải cho cành hoa: đề bài dài xuống dòng cũng không bị đè. */}
            <p className="flex items-center gap-2 font-serif text-sm font-bold italic text-primary">
              <Headphones className="size-5 shrink-0" aria-hidden="true" />
              {comprehensionInstruction(item)}
            </p>
            <h1 ref={heading} tabIndex={-1} className="font-serif text-2xl font-semibold leading-snug text-foreground sm:text-3xl outline-none">{item.questionVi}</h1>
          </div>

          <TornCard className="flex min-h-36 items-center justify-center p-4">
            {lines ? <ListenControls lines={lines} /> : failed
              ? <p role="alert" className="text-sm text-destructive">Không nạp được lời thoại. Hãy quay lại và thử lại.</p>
              : <Skeleton className="h-24 w-full rounded-xl" />}
          </TornCard>

          {item.mode === 'number'
            ? <NumberAnswer item={item} chosen={answer?.choice} onChoose={choose} />
            : <OptionChoices item={item} chosen={answer?.choice} onChoose={choose} />}

          {answer && (
            <div className="flex flex-col gap-4">
              <p role="status" className={cn('flex items-start gap-2 text-lg font-semibold', correct ? 'text-success' : 'text-destructive')}>
                {correct ? <Check className="mt-0.5 size-6 shrink-0 stroke-[2.5]" aria-hidden="true" /> : <X className="mt-0.5 size-6 shrink-0 stroke-[2.5]" aria-hidden="true" />}
                {correct ? 'Đúng rồi' : (
                  // Nhãn không gãy giữa chừng; đáp án dài không vừa cạnh nhãn thì xuống dòng dưới nhãn.
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    <span className="whitespace-nowrap">Chưa đúng. Đáp án:</span>
                    <span className="min-w-0"><CorrectAnswerText item={item} /></span>
                  </span>
                )}
              </p>
              {lines && <TranscriptCard lines={lines} />}
            </div>
          )}
        </div>
      </div>
      {answer && (
        <div className="mx-auto flex w-full max-w-2xl shrink-0 flex-col gap-2 bg-background md:max-w-[760px] pb-3 pt-2">
          <Button ref={nextButton} size="quiz" disabled={busy} onClick={() => void run({ type: 'next' })}>
            {last ? 'Xem kết quả' : 'Câu tiếp'}<ArrowRight aria-hidden="true" />
          </Button>
        </div>
      )}
    </>
  );
}

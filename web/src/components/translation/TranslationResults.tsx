'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ChevronRight, X } from 'lucide-react';
import { formatDuration } from '@/components/practice/SessionFrame';
import { backHref, CONFIG_HREF, TranslationPrompt } from '@/components/translation/TranslationPrompt';
import { TranslationReview } from '@/components/translation/TranslationReview';
import { Button, buttonVariants } from '@/components/ui/button';
import { TRANSLATION_PART_QUESTIONS, translationIdsForLesson } from '@/lib/lesson-set';
import { recordSeenLessonIds } from '@/lib/practice-draft';
import type { TranslationData } from '@/lib/catalogs';
import { translationSentence } from '@/lib/translation';
import { createLessonTranslationSession, createRetrySession, translationTally, type TranslationSession } from '@/lib/translation-session';
import { startTranslation } from '@/lib/translation-store';
import { cn } from '@/lib/utils';

const PREVIEW_ROWS = 3;

export function TranslationResults({ session, data }: { session: TranslationSession; data: TranslationData }) {
  const router = useRouter();
  const [opened, setOpened] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const total = session.items.length;
  const tally = translationTally(session);
  const right = tally.automatic + tally.self;
  const weak = session.items.map((item, index) => ({ item, index })).filter(({ index }) => !session.answers[index]!.correct);
  const rows = showAll ? weak : weak.slice(0, PREVIEW_ROWS);
  const lessonSetLesson = session.lessonSet?.part === 'translation' ? session.lessonSet.lesson : null;
  const canPracticeMore = lessonSetLesson !== null && translationIdsForLesson(lessonSetLesson, data.items).length > total;

  async function retry() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const next = await startTranslation(createRetrySession(session, data));
      router.push(`${CONFIG_HREF}/phien?id=${encodeURIComponent(next.id)}`);
    } catch {
      setError('Không lưu được phiên mới. Hãy kiểm tra dung lượng và thử lại.');
      setBusy(false);
    }
  }

  async function startMoreRound() {
    if (busy || lessonSetLesson === null) return;
    setBusy(true);
    setError('');
    try {
      const poolSize = translationIdsForLesson(lessonSetLesson, data.items).length;
      const seen = recordSeenLessonIds(lessonSetLesson, 'translation', session.items.map((it) => it.id), poolSize);
      const next = await startTranslation(createLessonTranslationSession(lessonSetLesson, data, new Date(), Math.random, seen));
      router.push(`${CONFIG_HREF}/phien?id=${encodeURIComponent(next.id)}`);
    } catch {
      setError('Không lưu được phiên mới. Hãy kiểm tra dung lượng và thử lại.');
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto py-4">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6 pb-8">
        <Link href={backHref(session)} aria-label="Đóng kết quả" className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'size-11 rounded-xl')}><X aria-hidden="true" /></Link>
        <div role="status" className="sr-only">Xong lượt dịch. Đúng ý {right} trên {total} câu.</div>
        <h1 className="font-serif text-3xl font-semibold sm:text-4xl">Xong lượt dịch</h1>
        <div>
          <p className="text-muted-foreground">Đúng ý</p>
          <p className="font-serif text-muted-foreground"><span className="text-7xl font-semibold text-primary">{right}</span><span className="ml-2 text-2xl font-semibold">/ {total} câu</span></p>
        </div>
        <dl className="divide-y divide-border rounded-xl border border-border bg-card px-5">
          {([['Khớp mẫu', tally.automatic], ['Tự xác nhận', tally.self], ['Cần ôn', tally.review], ['Dùng gợi ý', tally.hinted]] as const).map(([label, value]) => (
            <div key={label} className="flex items-center gap-5 py-3">
              <dd className="order-first w-8 font-serif text-2xl font-semibold tabular-nums">{value}</dd>
              <dt>{label}</dt>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted-foreground">{formatDuration(session.elapsedSec)} · {Math.round(session.elapsedSec / total)} giây/câu</p>

        {weak.length > 0 && (
          <section aria-labelledby="translation-weak" className="flex flex-col gap-3 border-t border-border pt-6">
            <h2 id="translation-weak" className="font-serif text-2xl font-semibold">Câu cần ôn</h2>
            <ul className="flex flex-col gap-3">
              {rows.map(({ item, index }) => {
                const sentence = translationSentence(item.id, data.items)!;
                const open = opened === index;
                return (
                  <li key={item.id} className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 text-lg"><TranslationPrompt sentence={sentence} direction={item.direction} /></div>
                      <button type="button" aria-expanded={open} onClick={() => setOpened(open ? null : index)} className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-primary">
                        {open ? 'Ẩn đối chiếu' : 'Xem đối chiếu'}<ChevronRight className={cn('size-4', open && 'rotate-90')} aria-hidden="true" />
                      </button>
                    </div>
                    {open && <div className="mt-4 border-t border-border pt-4"><TranslationReview sentence={sentence} direction={item.direction} answer={session.answers[index]!} /></div>}
                  </li>
                );
              })}
            </ul>
            {weak.length > PREVIEW_ROWS && (
              <Button variant="ghost" size="quiz" className="self-start" aria-expanded={showAll} onClick={() => setShowAll((value) => !value)}>
                {showAll ? 'Thu gọn' : `+${weak.length - PREVIEW_ROWS} câu nữa`}
              </Button>
            )}
          </section>
        )}

        {error && <p role="alert" className="text-sm text-destructive">✕ {error}</p>}
        <div className="flex flex-col gap-3">
          {canPracticeMore && (
            <Button size="quiz" disabled={busy} onClick={() => void startMoreRound()}>
              {busy ? 'Đang mở…' : `Luyện thêm ${TRANSLATION_PART_QUESTIONS} câu mới`}
              <ArrowRight aria-hidden="true" />
            </Button>
          )}
          {weak.length > 0 && (
            <Button size="quiz" variant={canPracticeMore ? 'outline' : 'default'} disabled={busy} onClick={() => void retry()}>
              {busy ? 'Đang mở…' : `Luyện ${weak.length} câu cần ôn`}
              <ArrowRight aria-hidden="true" />
            </Button>
          )}
          <Link href={backHref(session)} className={buttonVariants({ size: 'quiz', variant: canPracticeMore || weak.length > 0 ? 'outline' : 'default' })}>
            {session.lessonSet ? `Về Bài tập bài ${session.lessonSet.lesson}` : 'Lượt mới'}
          </Link>
        </div>
      </div>
    </div>
  );
}

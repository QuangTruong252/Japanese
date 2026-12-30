'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Clock } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ListRow, TornCard } from '@/components/PaperKit';
import { Button, buttonVariants } from '@/components/ui/button';
import { describePracticeDraft, useActiveDrafts } from '@/lib/active-drafts';
import { db } from '@/lib/db';

function FeaturedDraft({ href, title, detail }: { href: string; title: string; detail: string }) {
  return (
    <TornCard className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <h2 className="font-serif text-xl font-semibold text-foreground sm:text-2xl">{title}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{detail}</p>
      </div>
      <Link href={href} className={buttonVariants({ size: 'quiz' })} aria-label={title}>
        Tiếp tục <ArrowRight aria-hidden="true" />
      </Link>
    </TornCard>
  );
}

function DraftError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
      <p>{message}</p>
      <Button variant="outline" onClick={retry}>Thử lại</Button>
    </div>
  );
}

export function ActiveDraftRows({ includeVocab = false, featured = false }: { includeVocab?: boolean; featured?: boolean }) {
  const { practiceDraft, vocabDraft } = useActiveDrafts();
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((n) => n + 1);
  const dictation = useLiveQuery(
    async () => {
      try {
        const draft = await db.dictationSessions.orderBy('updatedAt').reverse().filter((s) => !s.completedAt && s.index < s.sentences.length).first();
        return { draft, error: false };
      } catch {
        return { draft: undefined, error: true };
      }
    },
    [attempt],
  );

  const comprehension = useLiveQuery(
    async () => {
      try {
        const sessions = await db.comprehensionSessions.orderBy('updatedAt').reverse().filter((s) => !s.lessonSet).toArray();
        const open = sessions.filter((s) => !s.completedAt);
        if (open.length === 0) return { draft: undefined, error: false };
        const [{ findResumableComprehension, comprehensionSessionScope }, { loadComprehension }, { isLessonNumber }] = await Promise.all([
          import('@/lib/comprehension-session'), import('@/lib/catalogs'), import('@/lib/lesson-range'),
        ]);
        const data = await loadComprehension(Math.max(1, ...open.map(comprehensionSessionScope).filter(isLessonNumber)));
        return { draft: findResumableComprehension(open, data), error: false };
      } catch {
        return { draft: undefined, error: true };
      }
    },
    [attempt],
  );

  const scopeLabel = dictation?.draft && (dictation.draft.lessonSet ? `Bài tập bài ${dictation.draft.lessonSet.lesson}` : `Bài 1–${dictation.draft.scope}`);

  return (
    <div className="flex flex-col gap-2 empty:hidden">
      {practiceDraft && (featured ? (
        <FeaturedDraft
          href={practiceDraft.resumeHref}
          title={practiceDraft.label === 'Ôn tập' ? 'Tiếp tục ôn tập' : 'Tiếp tục bài tập'}
          detail={`Câu ${practiceDraft.currentQuestionIndex}/${practiceDraft.totalQuestions}`}
        />
      ) : (
        <ListRow
          href={practiceDraft.resumeHref}
          icon={<Clock />}
          title="Phiên đang dở"
          detail={describePracticeDraft(practiceDraft)}
        />
      ))}
      {dictation?.error && <DraftError message="Không đọc được nháp nghe." retry={retry} />}
      {dictation?.draft && (featured && !practiceDraft ? (
        <FeaturedDraft
          href={`/nghe-moi-ngay/phien?id=${encodeURIComponent(dictation.draft.id)}`}
          title="Tiếp tục nghe"
          detail={`${scopeLabel} · Câu ${dictation.draft.index + 1}/${dictation.draft.sentences.length}`}
        />
      ) : (
        <ListRow
          href={`/nghe-moi-ngay/phien?id=${encodeURIComponent(dictation.draft.id)}`}
          icon={<Clock />}
          title="Nghe đang dở"
          detail={`${scopeLabel} · Câu ${dictation.draft.index + 1}/${dictation.draft.sentences.length}`}
        />
      ))}
      {comprehension?.error && <DraftError message="Không đọc được nháp nghe hiểu." retry={retry} />}
      {comprehension?.draft && (featured && !practiceDraft && !dictation?.draft ? (
        <FeaturedDraft
          href={`/luyen-tap/nghe-hieu/phien?id=${encodeURIComponent(comprehension.draft.id)}`}
          title="Tiếp tục nghe hiểu"
          detail={`Bài 1–${comprehension.draft.scope} · Câu ${comprehension.draft.index + 1}/${comprehension.draft.items.length}`}
        />
      ) : (
        <ListRow
          href={`/luyen-tap/nghe-hieu/phien?id=${encodeURIComponent(comprehension.draft.id)}`}
          icon={<Clock />}
          title="Nghe hiểu đang dở"
          detail={`Bài 1–${comprehension.draft.scope} · Câu ${comprehension.draft.index + 1}/${comprehension.draft.items.length}`}
        />
      ))}
      {includeVocab && vocabDraft && (
        <ListRow
          href={vocabDraft.resumeHref}
          icon={<Clock />}
          title={`Học từ vựng Bài ${vocabDraft.lesson}`}
          detail={`Từ ${vocabDraft.currentWordIndex}/${vocabDraft.totalWords}`}
        />
      )}
    </div>
  );
}

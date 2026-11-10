'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, AudioLines, Check } from 'lucide-react';
import { FeatureIcon, type FeatureIconName } from '@/components/FeatureIcon';
import { Accent, BackLink, BookSpread, PageTitle, PartRow, TornCard } from '@/components/PaperKit';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { createLessonComprehensionSession, findResumableComprehension } from '@/lib/comprehension-session';
import { startComprehension } from '@/lib/comprehension-store';
import { createLessonDictationSession } from '@/lib/dictation-session';
import { startDictation } from '@/lib/dictation-store';
import { LESSON_SET_PARTS, practiceConfig, readingForLesson, selectPracticeQuestions, type PartScore } from '@/lib/lesson-set';
import { clearNewSessionRequest, loadPracticeDraft, PRACTICE_DRAFT_VERSION, savePracticeDraft } from '@/lib/practice-draft';
import { DEFAULT_READING_FILTER } from '@/lib/reading';
import { openReadingSession } from '@/lib/reading-store';
import { createLessonTranslationSession } from '@/lib/translation-session';
import { startTranslation } from '@/lib/translation-store';
import type { LessonSetPart } from '@/types';
import { useLessonSet } from './useLessonSet';

// Nghe hiểu dùng icon sóng âm trong khung thoại (lucide) để khác icon tai nghe của Nghe chép.
const ICONS: Record<Exclude<LessonSetPart, 'comprehension'>, FeatureIconName> = {
  vocab: 'vocab',
  grammar: 'grammar',
  dictation: 'listening',
  translation: 'dialogue',
  reading: 'reading',
};

const TITLES = Object.fromEntries(LESSON_SET_PARTS.map((p) => [p.part, p.title])) as Record<LessonSetPart, string>;

// Phần đọc chỉ có một bài nên tên bài cho người học biết sẽ đọc gì hơn là con số.
const countText = (part: LessonSetPart, count: number, lesson: number) =>
  part === 'reading' ? (readingForLesson(lesson)?.titleVi ?? '1 bài') : `${count} câu`;

function ScoreMark({ score }: { score?: PartScore }) {
  if (!score) return <span className="shrink-0 text-sm text-muted-foreground">Chưa làm</span>;
  return (
    <span className="flex shrink-0 items-center gap-1 text-sm tabular-nums text-muted-foreground">
      <span className="sr-only">Đã làm, đúng </span>
      {score.correct}/{score.total}
      <Check className="size-4" aria-hidden="true" />
    </span>
  );
}

export function LessonSetHub({ lesson }: { lesson: number }) {
  const router = useRouter();
  const set = useLessonSet(lesson);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Phần luyện tập đang chờ người học quyết định có thay nháp luyện tập đang dở hay không.
  const [pendingPart, setPendingPart] = useState<'vocab' | 'grammar' | null>(null);
  const keepDraftRef = useRef<HTMLButtonElement>(null);

  function startPractice(part: 'vocab' | 'grammar', replace: boolean) {
    const draft = loadPracticeDraft();
    const sameSet = draft?.config?.lessonSet?.lesson === lesson && draft.config.lessonSet.part === part;
    if (draft && !sameSet && !replace) { setPendingPart(part); return; }
    if (!sameSet) {
      const questions = selectPracticeQuestions(set.pool.questions, lesson, part);
      const saved = savePracticeDraft({
        version: PRACTICE_DRAFT_VERSION, sessionId: crypto.randomUUID(), questions, currentIndex: 0, results: [], elapsedSec: 0,
        savedAt: Date.now(), config: practiceConfig(lesson, part),
      });
      if (!saved) throw new Error('draft');
    }
    clearNewSessionRequest();
    router.push(`/luyen-tap/phien?resume=${Date.now()}`);
  }

  async function start(part: LessonSetPart) {
    if (busy || !set.ready) return;
    setBusy(true);
    setError('');
    try {
      const records = set.records!;
      if (part === 'vocab' || part === 'grammar') {
        startPractice(part, false);
        setBusy(false);
        return;
      }
      if (part === 'dictation') {
        const session = records.dictation.find((s) => s.lessonSet?.part === part && !s.completedAt) ?? await startDictation(createLessonDictationSession(lesson));
        router.push(`/nghe-moi-ngay/phien?id=${encodeURIComponent(session.id)}`);
      } else if (part === 'translation') {
        const session = records.translation.find((s) => s.lessonSet?.part === part && !s.completedAt) ?? await startTranslation(createLessonTranslationSession(lesson));
        router.push(`/luyen-tap/dich-cau/phien?id=${encodeURIComponent(session.id)}`);
      } else if (part === 'comprehension') {
        const session = findResumableComprehension(records.comprehension) ?? await startComprehension(createLessonComprehensionSession(lesson));
        router.push(`/luyen-tap/nghe-hieu/phien?id=${encodeURIComponent(session.id)}`);
      } else {
        const passage = readingForLesson(lesson);
        if (!passage) throw new Error('reading');
        const session = await openReadingSession(passage, { lesson, ...DEFAULT_READING_FILTER }, { lesson, part });
        router.push(`/luyen-tap/doc-hieu/phien?id=${encodeURIComponent(session.id)}`);
      }
    } catch {
      setError('Không lưu được phiên. Hãy kiểm tra dung lượng và thử lại.');
      setBusy(false);
    }
  }

  const { counts, parts, scores, next, weakest, done } = set;
  const focus = next ?? weakest;
  const focusScore = focus ? scores[focus] : undefined;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-3 sm:px-6 lg:max-w-[1200px] lg:px-8">
      <BackLink href={`/hoc/${lesson}`} label={`Bài ${lesson}`} />
      {set.error ? (
        <div role="alert" className="space-y-4 py-8">
          <p>Không đọc được dữ liệu bài tập.</p>
          <Button variant="outline" onClick={set.retry}>Thử lại</Button>
        </div>
      ) : !set.ready || !counts ? (
        <div aria-busy="true" className="space-y-6"><Skeleton className="h-10 w-56" /><Skeleton className="h-48 w-full rounded-xl" /></div>
      ) : (
        <BookSpread
          leftWidth="narrow"
          sticky="left"
          stickyTop="4.25rem"
          className="max-lg:space-y-6"
          left={
            <div className="space-y-6">
              <div className="relative">
                <PageTitle title={`Bài tập bài ${lesson}`} meta={`${done}/${parts.length} phần đã làm`} />
                <Accent kind="sprig-right" className="-top-3 right-0 block w-28 sm:w-32" />
              </div>
              {focus && (
                <TornCard className="flex flex-col gap-4">
                  <p className="font-serif text-sm font-bold tracking-wide text-primary">{next ? '/ Tiếp theo /' : '/ Xong /'}</p>
                  <div>
                    <h2 className="font-serif text-2xl font-semibold text-foreground">{TITLES[focus]}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {next || !focusScore ? countText(focus, counts[focus], lesson) : `Điểm thấp nhất · ${focusScore.correct}/${focusScore.total}`}
                    </p>
                  </div>
                  <Button size="quiz" className="w-full font-semibold" disabled={busy} onClick={() => void start(focus)}>
                    {busy ? 'Đang mở…' : next ? 'Bắt đầu' : 'Làm lại'}
                    <ArrowRight aria-hidden="true" />
                  </Button>
                </TornCard>
              )}
              {error && <p role="alert" className="text-sm text-destructive">✕ {error}</p>}
            </div>
          }
          right={
            <ul className="space-y-2">
              {parts.map((part) => (
                <li key={part}>
                  <PartRow
                    onClick={() => void start(part)}
                    icon={part === 'comprehension' ? <AudioLines /> : <FeatureIcon name={ICONS[part]} />}
                    title={TITLES[part]}
                    detail={countText(part, counts[part], lesson)}
                    trailing={<ScoreMark score={scores[part]} />}
                  />
                </li>
              ))}
            </ul>
          }
        />
      )}
      <AlertDialog open={pendingPart !== null} onOpenChange={(open) => { if (!open) setPendingPart(null); }}>
        <AlertDialogContent initialFocus={keepDraftRef}>
          <AlertDialogHeader>
            <AlertDialogTitle>Bạn có phiên đang dở</AlertDialogTitle>
            <AlertDialogDescription>Tiếp tục phiên cũ hoặc thay bằng phần {pendingPart ? TITLES[pendingPart] : ''}.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="ghost" onClick={() => setPendingPart(null)}>Quay lại</Button>
            <Button variant="outline" onClick={() => {
              const part = pendingPart;
              setPendingPart(null);
              if (part) try { startPractice(part, true); } catch { setError('Không lưu được phiên. Hãy thử lại.'); }
            }}>Thay phiên cũ</Button>
            <Button ref={keepDraftRef} onClick={() => {
              const draft = loadPracticeDraft();
              setPendingPart(null);
              clearNewSessionRequest();
              if (draft) router.push(`${draft.config?.mode === 'due' ? '/on-tap/phien' : '/luyen-tap/phien'}?resume=${Date.now()}`);
            }}>Học tiếp</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}

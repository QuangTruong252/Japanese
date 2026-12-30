'use client';

import type { ReactNode } from 'react';
import { Pause, Play, X } from 'lucide-react';
import { Furigana } from '@/components/Furigana';
import { Kbd, TornCard } from '@/components/PaperKit';
import { Button } from '@/components/ui/button';
import { StepProgress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { PromptDialogue, type DialogueBlankState } from '@/components/practice/PromptDialogue';
import { AnswerPanel, NextButton } from '@/components/practice/AnswerPanel';
import { MatchingMistakes } from '@/components/practice/MatchingFeedback';
import { reviewMatchingPairs } from '@/lib/matching-feedback';
import { answerFeedback, feedbackSpeech } from '@/lib/answer-feedback';
import { particleHint } from '@/lib/practice-draft';
import { containsJapanese, stripFurigana } from '@/lib/japanese';
import { emphasisSegments } from '@/lib/grammar';
import { BLANK } from '@/lib/prompt-lines';
import { cn } from '@/lib/utils';
import type { AnswerResult, QuestionItem } from '@/types';


export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function SessionShell({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <main className="fixed inset-0 z-40 bg-background overflow-hidden">
      <div
        className={cn(
          'mx-auto flex h-full w-full max-w-2xl flex-col md:max-w-[760px] px-4 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] sm:px-6',
          className,
        )}
      >
        {children}
      </div>
    </main>
  );
}

export function KeyHints({ items }: { items: { keys: string; label: string }[] }) {
  if (items.length === 0) return null;
  return (
    <aside
      aria-label="Phím tắt"
      className="absolute right-6 top-20 hidden space-y-2 rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground xl:[@media(hover:hover)_and_(pointer:fine)]:block"
    >
      {items.map(({ keys, label }) => (
        <p key={keys} className="flex items-center gap-2">
          <Kbd always>{keys}</Kbd>
          {label}
        </p>
      ))}
    </aside>
  );
}

export function SessionHeader({
  regionLabel,
  exitLabel,
  onExit,
  index,
  total,
  progress,
  duration,
  isPaused,
  pauseLabel,
  pauseDisabled,
  onTogglePause,
}: {
  regionLabel: string;
  exitLabel: string;
  onExit: () => void;
  index: number;
  total: number;
  progress: number;
  duration?: number;
  isPaused?: boolean;
  pauseLabel?: string;
  pauseDisabled?: boolean;
  onTogglePause?: () => void;
}) {
  return (
    <div role="group" aria-label={regionLabel} className="flex h-16 shrink-0 items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 shrink-0 rounded-full border border-border bg-secondary text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={onExit}
        aria-label={exitLabel}
      >
        <X className="size-5" aria-hidden="true" />
      </Button>

      <StepProgress step={index + 1} done={progress * total} total={total} label="Tiến độ phiên" className="mx-1 flex-1" />

      {onTogglePause && (
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 shrink-0 rounded-full border border-border bg-secondary text-foreground hover:bg-muted"
            onClick={onTogglePause}
            disabled={pauseDisabled}
            aria-label={pauseLabel}
          >
            {isPaused ? <Play className="size-5" aria-hidden="true" /> : <Pause className="size-5" aria-hidden="true" />}
          </Button>
          <span className="w-9 shrink-0 text-sm tabular-nums text-muted-foreground">{formatDuration(duration ?? 0)}</span>
          <span className="h-5 w-px shrink-0 bg-border" aria-hidden="true" />
        </>
      )}
      <span className="shrink-0 text-sm font-semibold tabular-nums text-muted-foreground">
        {index + 1}/{total}
      </span>
    </div>
  );
}

export function PauseLayer({
  title,
  resumeLabel,
  onResume,
}: {
  title: string;
  resumeLabel: string;
  onResume: () => void;
}) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-background p-2 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150">
      <div className="w-full max-w-sm">
        <TornCard className="space-y-4 text-center">
          <h2 className="font-serif text-xl font-semibold text-foreground">{title}</h2>
          <Button size="quiz" className="w-full font-semibold" onClick={onResume}>
            <Play aria-hidden="true" />
            {resumeLabel}
          </Button>
        </TornCard>
      </div>
    </div>
  );
}

function questionInstruction(question: QuestionItem): string {
  if (question.context) return question.context;
  switch (question.type) {
    case 'mc':
      return 'Chọn nghĩa đúng';
    case 'cloze':
      return 'Điền từ thích hợp vào chỗ trống';
    case 'listening':
      return 'Nghe và nhập lại câu tiếng Nhật';
    case 'matching':
      return 'Ghép các cặp từ tương ứng';
    case 'reorder':
      return 'Sắp xếp các từ thành câu hoàn chỉnh';
    default:
      return 'Chọn đáp án đúng';
  }
}

function FilledLine({ line, filled, className }: { line: string; filled?: string; className: string }) {
  if (!filled || !line.includes(BLANK)) return <Furigana text={line} className={className} />;
  const text = line.replace(BLANK, `*${filled}*`);
  return <Furigana text={text} marks={emphasisSegments(text)} className={className} />;
}

export function QuestionPrompt({
  question,
  filled,
  multiBlank,
}: {
  question: QuestionItem;
  filled?: string;
  multiBlank?: {
    slotStates: Record<number, DialogueBlankState>;
    onSelectSlot?: (index: number) => void;
  };
}) {
  const conjugationPill = question.conjugationMeta ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
      <span>{question.conjugationMeta.formLabel}</span>
      {question.conjugationMeta.groupLabel && (
        <>
          <span aria-hidden="true" className="text-muted-foreground">·</span>
          <span>{question.conjugationMeta.groupLabel}</span>
        </>
      )}
    </span>
  ) : null;

  if (question.promptLines?.length) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-sm text-muted-foreground">{questionInstruction(question)}</p>
        {conjugationPill}
        <PromptDialogue
          lines={question.promptLines}
          filled={filled}
          slotStates={multiBlank?.slotStates}
          onSelectSlot={multiBlank?.onSelectSlot}
        />
        {question.situationVi && <p className="max-w-prose text-sm text-muted-foreground">{question.situationVi}</p>}
      </div>
    );
  }
  const isJp = containsJapanese(question.prompt);
  const lines = question.prompt.split('\n');
  const isShort = lines.length === 1 && stripFurigana(question.prompt).length <= 12;
  const jpClass = cn(
    'jp-display max-w-full font-bold text-foreground',
    isShort ? 'text-4xl sm:text-5xl lg:text-6xl' : 'text-2xl sm:text-3xl lg:text-4xl',
  );
  return (
    <div className="flex flex-col items-center text-center">
      <p className="text-sm text-muted-foreground">{questionInstruction(question)}</p>
      {conjugationPill && <div className="mt-2">{conjugationPill}</div>}
      {question.type !== 'listening' && question.type !== 'matching' &&
        (isJp ? (
          <div className="mt-3 flex max-w-full flex-col items-center gap-2">
            {lines.map((line, i) => (
              <FilledLine key={i} line={line} filled={filled} className={cn(jpClass, 'justify-center')} />
            ))}
          </div>
        ) : (
          <p className="mt-3 max-w-full break-words font-serif text-2xl font-semibold text-foreground sm:text-3xl lg:text-4xl">
            {question.prompt}
          </p>
        ))}
    </div>
  );
}

export function FeedbackPanel({
  question,
  result,
  isLast,
  onNext,
}: {
  question: QuestionItem;
  result: AnswerResult;
  isLast: boolean;
  onNext: () => void;
}) {
  const correct = result.isCorrect;
  const { wrongNote, ...feedback } = answerFeedback(question, result);
  const isMultiBlank = (question.blanks?.length ?? 0) > 1;
  const spelling = !correct && !isMultiBlank && result.userAnswer ? particleHint(result.userAnswer, question.answer) : null;
  const pairs = question.type === 'matching' && question.pairs ? question.pairs : null;
  const wrongPairs = pairs && !correct ? reviewMatchingPairs(pairs, result.userAnswer, result.mistakes).wrong.length : 0;

  return (
    <AnswerPanel
      status={correct ? 'correct' : 'incorrect'}
      title={wrongPairs > 0 ? `Chưa đúng · ${wrongPairs} cặp ghép sai` : undefined}
      speech={feedbackSpeech(question)}
      wrongNote={[wrongNote, spelling].filter(Boolean).join('\n') || undefined}
      {...feedback}
      footer={<NextButton last={isLast} onNext={onNext} />}
    >
      {!correct && pairs && <MatchingMistakes pairs={pairs} userAnswer={result.userAnswer} mistakes={result.mistakes} expandable />}
    </AnswerPanel>
  );
}

export function SessionNotice({ message, children }: { message: string; children: ReactNode }) {
  return (
    <SessionShell className="items-center justify-center">
      <div className="w-full max-w-sm">
        <TornCard className="space-y-4 text-center">
          <p className="text-base text-foreground">{message}</p>
          <div className="flex flex-col gap-2">{children}</div>
        </TornCard>
      </div>
    </SessionShell>
  );
}

export function SessionSkeleton() {
  return (
    <SessionShell>
      <div className="flex h-16 shrink-0 items-center gap-2">
        <Skeleton className="size-11 rounded-full" />
        <Skeleton className="mx-1 h-1.5 flex-1 rounded-full" />
        <Skeleton className="size-11 rounded-full" />
        <Skeleton className="h-4 w-16" />
      </div>
      <div className="my-auto space-y-8">
        <div className="space-y-3 text-center">
          <Skeleton className="mx-auto h-4 w-40" />
          <Skeleton className="mx-auto h-10 w-56" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
        </div>
      </div>
    </SessionShell>
  );
}

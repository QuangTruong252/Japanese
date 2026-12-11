'use client';

import { useCallback, useEffect, useMemo } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import { Furigana } from '@/components/Furigana';
import { Button } from '@/components/ui/button';
import { AnswerOption, type AnswerOptionState } from './AnswerOption';
import { stripFurigana } from '@/lib/japanese';
import { targetTypeFromId } from '@/lib/practice';
import { optionKeyIndex } from '@/lib/session-keys';
import { isTypingTarget } from '@/lib/shadowing';
import { cn } from '@/lib/utils';
import type { AnswerResult, FillBlankSlot, QuestionItem } from '@/types';

const INTERACTIVE_TAGS = new Set(['BUTTON', 'A', 'SUMMARY', 'INPUT', 'TEXTAREA', 'SELECT']);

function isSlotCorrect(blank: FillBlankSlot, chosen: string | undefined): boolean {
  if (chosen === undefined) return false;
  return [blank.answer, ...(blank.accept ?? [])].includes(chosen);
}

export interface QuestionMultiFillProps {
  question: QuestionItem;
  answered: boolean;
  onAnswer: (results: AnswerResult[]) => void;
  paused?: boolean;
  activeSlot: number;
  selected: Record<number, string>;
  onSelectSlot: (index: number) => void;
  onChoose: (slotIndex: number, choice: string) => void;
}

export function QuestionMultiFill({
  question,
  answered,
  onAnswer,
  paused = false,
  activeSlot,
  selected,
  onSelectSlot,
  onChoose,
}: QuestionMultiFillProps) {
  const blanks = useMemo(() => question.blanks ?? [], [question.blanks]);
  const safeSlot = activeSlot >= 0 && activeSlot < blanks.length ? activeSlot : 0;
  const currentBlank = blanks[safeSlot];
  const choices = useMemo(() => currentBlank?.choices ?? [], [currentBlank]);
  const allFilled = blanks.length > 0 && blanks.every((_, i) => Boolean(selected[i]));

  const handleSubmit = useCallback(() => {
    if (answered || !allFilled) return;
    // Gộp kết quả theo targetId để FSRS chỉ áp một lần cho mỗi mục tiêu khi nhiều ô dùng chung targetId.
    const grouped = new Map<string, { isCorrect: boolean; answers: string[] }>();
    blanks.forEach((blank, i) => {
      const chosen = selected[i] ?? '';
      const ok = isSlotCorrect(blank, chosen);
      const prev = grouped.get(blank.targetId);
      if (prev) {
        prev.isCorrect = prev.isCorrect && ok;
        prev.answers.push(chosen);
      } else {
        grouped.set(blank.targetId, { isCorrect: ok, answers: [chosen] });
      }
    });
    const results: AnswerResult[] = [...grouped.entries()].map(([targetId, g]) => ({
      targetId,
      targetType: targetTypeFromId(targetId),
      isCorrect: g.isCorrect,
      elapsedMs: 0,
      usedHint: false,
      userAnswer: g.answers.join(' · '),
    }));
    onAnswer(results);
  }, [answered, allFilled, blanks, selected, onAnswer]);

  useEffect(() => {
    if (answered || paused) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const idx = optionKeyIndex(e, choices.length);
      if (idx !== null) {
        e.preventDefault();
        onChoose(safeSlot, choices[idx]!);
        return;
      }

      if (e.key === 'Enter' && allFilled && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (isTypingTarget(e.target)) return;
        const tag = (e.target as HTMLElement | null)?.tagName?.toUpperCase();
        if (tag && INTERACTIVE_TAGS.has(tag)) return;
        e.preventDefault();
        handleSubmit();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [answered, paused, choices, safeSlot, onChoose, allFilled, handleSubmit]);

  const stateOf = (choice: string): AnswerOptionState => {
    if (!currentBlank) return 'idle';
    const chosen = selected[safeSlot];
    if (!answered) return chosen === choice ? 'selected' : 'idle';

    const thisCorrect = isSlotCorrect(currentBlank, choice);
    const chosenCorrect = isSlotCorrect(currentBlank, chosen);
    if (thisCorrect) return chosenCorrect ? 'correct' : 'revealed-correct';
    return chosen === choice ? 'incorrect' : 'idle';
  };

  if (!currentBlank) return null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Chọn chỗ trống">
        {blanks.map((blank, i) => {
          const isActive = i === safeSlot;
          const chosen = selected[i];
          const slotCorrect = answered ? isSlotCorrect(blank, chosen) : null;

          return (
            <button
              key={blank.index}
              type="button"
              onClick={() => onSelectSlot(i)}
              aria-pressed={isActive}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium',
                'transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring',
                slotCorrect === true
                  ? cn('border-success bg-success/10 text-success', isActive && 'ring-1 ring-success')
                  : slotCorrect === false
                    ? cn('border-destructive bg-destructive/10 text-destructive', isActive && 'ring-1 ring-destructive')
                    : isActive
                      ? 'border-primary bg-accent text-primary ring-1 ring-primary'
                      : chosen
                        ? 'border-primary/50 bg-secondary text-foreground hover:bg-accent'
                        : 'border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              <span>{`Ô ${i + 1}`}</span>
              {chosen && (
                <span className="jp text-sm font-semibold">
                  {stripFurigana(chosen)}
                </span>
              )}
              {slotCorrect === true && (
                <>
                  <Check className="size-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
                  <span className="sr-only">Đúng</span>
                </>
              )}
              {slotCorrect === false && (
                <>
                  <X className="size-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
                  <span className="sr-only">Chưa đúng</span>
                </>
              )}
            </button>
          );
        })}
      </div>

      {currentBlank.cueVi && (
        <p className="text-sm text-muted-foreground">{currentBlank.cueVi}</p>
      )}

      <div
        className="flex flex-col gap-2 lg:grid lg:grid-cols-2"
        role="group"
        aria-label={`Lựa chọn cho ô ${safeSlot + 1}`}
      >
        {choices.map((choice, i) => (
          <AnswerOption
            key={choice}
            index={i + 1}
            state={stateOf(choice)}
            disabled={answered}
            onClick={() => onChoose(safeSlot, choice)}
          >
            {choice.includes('[') ? <Furigana text={choice} zoomable={false} /> : choice}
          </AnswerOption>
        ))}
      </div>

      {!answered && (
        <Button
          type="button"
          size="quiz"
          className="w-full font-semibold"
          disabled={!allFilled}
          onClick={handleSubmit}
        >
          Kiểm tra
          <ArrowRight aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}

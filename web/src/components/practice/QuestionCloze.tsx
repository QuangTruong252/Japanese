'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { JpInput } from './JpInput';
import type { QuestionProps } from './types';
import { checkTextAnswer, targetTypeFromId } from '@/lib/practice';
import { optionKeyIndex } from '@/lib/session-keys';
import { cn } from '@/lib/utils';

export function QuestionCloze({ question, answered, onAnswer, paused = false }: QuestionProps) {
  const [value, setValue] = useState('');
  const [useTyping, setUseTyping] = useState(false);
  const [chosenChip, setChosenChip] = useState<string | null>(null);

  const particleBank = useMemo(() => question.particleBank ?? [], [question.particleBank]);
  const showChips = particleBank.length > 0 && !useTyping;

  const pickChip = useCallback(
    (choice: string) => {
      if (answered) return;
      setChosenChip(choice);
      onAnswer([
        {
          targetId: question.targetId,
          targetType: targetTypeFromId(question.targetId),
          isCorrect: checkTextAnswer(choice, question),
          elapsedMs: 0,
          usedHint: false,
          userAnswer: choice,
        },
      ]);
    },
    [answered, onAnswer, question],
  );

  useEffect(() => {
    if (!showChips || answered || paused) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const i = optionKeyIndex(e, Math.min(9, particleBank.length));
      if (i !== null) {
        e.preventDefault();
        pickChip(particleBank[i]!);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showChips, answered, paused, particleBank, pickChip]);

  const handleSubmit = () => {
    if (answered || value.trim().length === 0) return;
    const isCorrect = checkTextAnswer(value, question);
    onAnswer([
      {
        targetId: question.targetId,
        targetType: targetTypeFromId(question.targetId),
        isCorrect,
        elapsedMs: 0,
        usedHint: false,
        userAnswer: value.trim(),
      },
    ]);
  };

  const handleDontKnow = () => {
    if (answered) return;
    onAnswer([
      {
        targetId: question.targetId,
        targetType: targetTypeFromId(question.targetId),
        isCorrect: false,
        elapsedMs: 0,
        usedHint: false,
        userAnswer: '',
      },
    ]);
  };

  if (showChips) {
    return (
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6" role="group" aria-label="Chọn trợ từ">
          {particleBank.map((particle, i) => {
            const isCorrectChoice = answered && checkTextAnswer(particle, question);
            const isWrongChosen = answered && !isCorrectChoice && chosenChip === particle;
            const isDimmed = answered && !isCorrectChoice && !isWrongChosen;

            return (
              <button
                key={particle}
                type="button"
                aria-disabled={answered}
                onClick={answered ? undefined : () => pickChip(particle)}
                className={cn(
                  'relative flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 py-2',
                  'transition-colors duration-150 ease-out outline-none focus-visible:ring-3 focus-visible:ring-ring',
                  'active:translate-y-px',
                  answered && 'pointer-events-none',
                  isDimmed && 'opacity-50',
                  isCorrectChoice
                    ? 'border-success bg-success/10 text-success ring-1 ring-success'
                    : isWrongChosen
                      ? 'border-destructive bg-destructive/10 text-destructive ring-1 ring-destructive motion-safe:animate-jp-shake'
                      : 'border-border bg-card text-foreground hover:bg-accent',
                )}
              >
                {i < 9 && !answered && (
                  <span
                    aria-hidden="true"
                    className="hidden text-xs tabular-nums text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:inline"
                  >
                    {i + 1}
                  </span>
                )}
                <span className="jp text-lg font-medium">{particle}</span>
                {isCorrectChoice && (
                  <>
                    <Check className="size-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
                    <span className="sr-only">Đáp án đúng</span>
                  </>
                )}
                {isWrongChosen && (
                  <>
                    <X className="size-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
                    <span className="sr-only">Chưa đúng</span>
                  </>
                )}
              </button>
            );
          })}
        </div>

        {!answered && (
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 w-full text-muted-foreground hover:text-foreground"
              onClick={() => setUseTyping(true)}
            >
              Gõ phím
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="quiz"
              className="w-full text-muted-foreground hover:text-foreground"
              onClick={handleDontKnow}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.code === 'Space') {
                  e.preventDefault();
                }
              }}
            >
              Chưa biết
            </Button>
          </div>
        )}
      </div>
    );
  }

  const state: 'idle' | 'correct' | 'incorrect' = !answered
    ? 'idle'
    : checkTextAnswer(value, question)
      ? 'correct'
      : 'incorrect';

  return (
    <div className="flex flex-col gap-4">
      <JpInput
        value={value}
        onChange={setValue}
        onSubmit={handleSubmit}
        disabled={answered}
        label="Đáp án điền từ"
        state={state}
      />
      {!answered && (
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            size="quiz"
            className="w-full font-semibold"
            disabled={value.trim().length === 0}
            onClick={handleSubmit}
          >
            Kiểm tra
            <ArrowRight aria-hidden="true" />
          </Button>
          {particleBank.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 w-full text-muted-foreground hover:text-foreground"
              onClick={() => setUseTyping(false)}
            >
              Chọn trợ từ
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="quiz"
            className="w-full text-muted-foreground hover:text-foreground"
            onClick={handleDontKnow}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.code === 'Space') {
                e.preventDefault();
              }
            }}
          >
            Chưa biết
          </Button>
        </div>
      )}
    </div>
  );
}

'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnswerOption, type AnswerOptionState } from './AnswerOption';
import { Furigana } from '@/components/Furigana';
import type { QuestionProps } from './types';
import { containsJapanese } from '@/lib/japanese';
import { createMatchingTracker, keyPairs } from '@/lib/matching';
import { shuffle } from '@/lib/practice';
import { cn } from '@/lib/utils';

export function QuestionMatching({
  question,
  answered,
  onAnswer,
}: QuestionProps) {
  const pairs = useMemo(() => question.pairs ?? [], [question.pairs]);

  const keyed = useMemo(() => keyPairs(pairs), [pairs]);

  const tracker = useMemo(() => createMatchingTracker(pairs), [pairs]);

  const leftItems = useMemo(
    () => shuffle(keyed.map((p) => ({ targetId: p.targetId, text: p.jp }))),
    [keyed],
  );
  const rightItems = useMemo(
    () => shuffle(keyed.map((p) => ({ targetId: p.targetId, text: p.vi }))),
    [keyed],
  );

  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [selectedRight, setSelectedRight] = useState<string | null>(null);
  const [matchedTargetIds, setMatchedTargetIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [incorrectPair, setIncorrectPair] = useState<{
    leftTargetId: string;
    rightTargetId: string;
  } | null>(null);

  const isResolvingRef = useRef<boolean>(false);

  useEffect(() => {
    tracker.start();
    if (pairs.length === 0) {
      onAnswer([]);
    }
  }, [pairs.length, onAnswer, tracker]);

  const resolvePair = useCallback(
    (leftId: string, rightId: string) => {
      const { matched, done } = tracker.resolve(leftId, rightId);
      if (matched) {
        setMatchedTargetIds((prev) => new Set(prev).add(leftId));
        setSelectedLeft(null);
        setSelectedRight(null);
        if (done) onAnswer(done);
      } else {
        setIncorrectPair({ leftTargetId: leftId, rightTargetId: rightId });
        isResolvingRef.current = true;

        setTimeout(() => {
          setIncorrectPair(null);
          setSelectedLeft(null);
          setSelectedRight(null);
          isResolvingRef.current = false;
        }, 350);
      }
    },
    [tracker, onAnswer],
  );

  const handleLeftClick = useCallback(
    (targetId: string) => {
      if (
        answered ||
        matchedTargetIds.has(targetId) ||
        isResolvingRef.current
      ) {
        return;
      }

      if (selectedRight !== null) {
        resolvePair(targetId, selectedRight);
      } else {
        setSelectedLeft(targetId);
      }
    },
    [answered, matchedTargetIds, selectedRight, resolvePair],
  );

  const handleRightClick = useCallback(
    (targetId: string) => {
      if (
        answered ||
        matchedTargetIds.has(targetId) ||
        isResolvingRef.current
      ) {
        return;
      }

      if (selectedLeft !== null) {
        resolvePair(selectedLeft, targetId);
      } else {
        setSelectedRight(targetId);
      }
    },
    [answered, matchedTargetIds, selectedLeft, resolvePair],
  );

  if (pairs.length === 0) {
    return (
      <div className="p-4 text-center text-sm text-destructive">
        Dữ liệu bài tập ghép cặp không hợp lệ.
      </div>
    );
  }

  const stateOfLeft = (targetId: string): AnswerOptionState => {
    if (incorrectPair?.leftTargetId === targetId) return 'incorrect';
    if (matchedTargetIds.has(targetId)) return 'correct';
    if (selectedLeft === targetId) return 'selected';
    return 'idle';
  };

  const stateOfRight = (targetId: string): AnswerOptionState => {
    if (incorrectPair?.rightTargetId === targetId) return 'incorrect';
    if (matchedTargetIds.has(targetId)) return 'correct';
    if (selectedRight === targetId) return 'selected';
    return 'idle';
  };

  return (
    <div
      className="grid grid-cols-2 gap-2"
      role="group"
      aria-label={question.context ?? 'Ghép cặp từ vựng và nghĩa tiếng Việt'}
    >
      {Array.from({ length: pairs.length }, (_, i) => {
        const leftItem = leftItems[i];
        const rightItem = rightItems[i];
        if (!leftItem || !rightItem) return null;
        const matchedLeft = matchedTargetIds.has(leftItem.targetId);
        const matchedRight = matchedTargetIds.has(rightItem.targetId);

        return (
          <Fragment key={`pair-row-${leftItem.targetId}-${rightItem.targetId}`}>
            <div
              className={cn('min-w-0 h-full flex', matchedLeft && 'opacity-40 transition-opacity duration-200')}
            >
              <AnswerOption
                state={stateOfLeft(leftItem.targetId)}
                disabled={matchedLeft || answered}
                className="h-full"
                onClick={() => handleLeftClick(leftItem.targetId)}
              >
                <Furigana text={leftItem.text} zoomable={false} />
              </AnswerOption>
            </div>

            <div
              className={cn('min-w-0 h-full flex', matchedRight && 'opacity-40 transition-opacity duration-200')}
            >
              <AnswerOption
                state={stateOfRight(rightItem.targetId)}
                disabled={matchedRight || answered}
                className="h-full"
                onClick={() => handleRightClick(rightItem.targetId)}
              >
                {containsJapanese(rightItem.text) ? <Furigana text={rightItem.text} zoomable={false} /> : rightItem.text}
              </AnswerOption>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}

'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnswerOption, type AnswerOptionState } from './AnswerOption';
import { Furigana } from '@/components/Furigana';
import type { QuestionProps } from './types';
import { matchingUserAnswer, shuffle, targetTypeFromId } from '@/lib/practice';
import { cn } from '@/lib/utils';
import type { AnswerResult } from '@/types';

export function QuestionMatching({
  question,
  answered,
  onAnswer,
}: QuestionProps) {
  const pairs = useMemo(() => question.pairs ?? [], [question.pairs]);

  // Xáo trộn riêng từng cột bằng shuffle
  const leftItems = useMemo(
    () => shuffle(pairs.map((p) => ({ targetId: p.targetId, text: p.jp }))),
    [pairs],
  );
  const rightItems = useMemo(
    () => shuffle(pairs.map((p) => ({ targetId: p.targetId, text: p.vi }))),
    [pairs],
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

  const failedTargetIdsRef = useRef<Set<string>>(new Set());
  const wrongAttemptsRef = useRef<{ leftTargetId: string; rightTargetId: string; targetId: string }[]>([]);
  const completedResultsRef = useRef<AnswerResult[]>([]);
  const lastMatchedAtRef = useRef<number>(0);
  const isResolvingRef = useRef<boolean>(false);

  // Khởi tạo mốc thời gian khi mount
  useEffect(() => {
    lastMatchedAtRef.current = performance.now();
    if (pairs.length === 0) {
      onAnswer([]);
    }
  }, [pairs.length, onAnswer]);

  const resolvePair = useCallback(
    (
      leftId: string,
      rightId: string,
      firstSelectedTargetId: string,
    ) => {
      const isMatch = leftId === rightId;

      if (isMatch) {
        const now = performance.now();
        const startTime = lastMatchedAtRef.current || now;
        const elapsedMs = Math.max(1, Math.round(now - startTime));
        lastMatchedAtRef.current = now;

        const targetId = leftId;
        const isCorrect = !failedTargetIdsRef.current.has(targetId);

        completedResultsRef.current.push({
          targetId,
          targetType: targetTypeFromId(targetId),
          isCorrect,
          elapsedMs,
          usedHint: false,
        });

        setMatchedTargetIds((prev) => {
          const next = new Set(prev);
          next.add(targetId);
          return next;
        });

        setSelectedLeft(null);
        setSelectedRight(null);

        // Khi đã chốt hết tất cả các cặp: gọi onAnswer MỘT LẦN duy nhất
        if (completedResultsRef.current.length === pairs.length) {
          // Câu sai kèm các lần ghép nhầm để màn kết quả không hiện "Chưa biết".
          onAnswer(completedResultsRef.current.map((r) => ({
            ...r,
            userAnswer: r.isCorrect ? undefined : matchingUserAnswer(
              wrongAttemptsRef.current.filter((attempt) => attempt.targetId === r.targetId), pairs,
            ),
          })));
        }
      } else {
        // Cố tình ghép sai: ghi nhận mục tiêu đang giải quyết bị sai
        failedTargetIdsRef.current.add(firstSelectedTargetId);
        wrongAttemptsRef.current.push({ leftTargetId: leftId, rightTargetId: rightId, targetId: firstSelectedTargetId });

        setIncorrectPair({ leftTargetId: leftId, rightTargetId: rightId });
        isResolvingRef.current = true;

        // Rung 300ms rồi trở về idle
        setTimeout(() => {
          setIncorrectPair(null);
          setSelectedLeft(null);
          setSelectedRight(null);
          isResolvingRef.current = false;
        }, 350);
      }
    },
    [onAnswer, pairs],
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

      // Nếu đã chọn ô bên phải -> Chốt cặp!
      if (selectedRight !== null) {
        resolvePair(targetId, selectedRight, selectedRight);
      } else {
        // Chọn ô trái hoặc đổi ô trái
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

      // Nếu đã chọn ô bên trái -> Chốt cặp!
      if (selectedLeft !== null) {
        resolvePair(selectedLeft, targetId, selectedLeft);
      } else {
        // Chọn ô phải hoặc đổi ô phải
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
      aria-label="Ghép cặp từ vựng và nghĩa tiếng Việt"
    >
      {Array.from({ length: pairs.length }, (_, i) => {
        const leftItem = leftItems[i];
        const rightItem = rightItems[i];
        if (!leftItem || !rightItem) return null;
        const matchedLeft = matchedTargetIds.has(leftItem.targetId);
        const matchedRight = matchedTargetIds.has(rightItem.targetId);

        return (
          <Fragment key={`pair-row-${leftItem.targetId}-${rightItem.targetId}`}>
            {/* Ô trái: tiếng Nhật */}
            <div
              className={cn('min-w-0 h-full flex', matchedLeft && 'opacity-40 transition-opacity duration-200')}
            >
              <AnswerOption
                state={stateOfLeft(leftItem.targetId)}
                disabled={matchedLeft || answered}
                className="h-full"
                onClick={() => handleLeftClick(leftItem.targetId)}
              >
                {/* pairs[].jp là notation furigana, không phải chữ đã dựng ruby */}
                <Furigana text={leftItem.text} zoomable={false} />
              </AnswerOption>
            </div>

            {/* Ô phải: tiếng Việt */}
            <div
              className={cn('min-w-0 h-full flex', matchedRight && 'opacity-40 transition-opacity duration-200')}
            >
              <AnswerOption
                state={stateOfRight(rightItem.targetId)}
                disabled={matchedRight || answered}
                className="h-full"
                onClick={() => handleRightClick(rightItem.targetId)}
              >
                {rightItem.text}
              </AnswerOption>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}

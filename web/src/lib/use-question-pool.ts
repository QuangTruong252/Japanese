'use client';

import { useCallback, useEffect, useState } from 'react';
import { loadDrills } from './catalogs.ts';
import { loadLessons, loadVocabMap } from './lessons.ts';
import { hasJapaneseVoice } from './tts.ts';
import type { QuestionItem } from '../types/index.ts';

interface Pool {
  key: string;
  attempt: number;
  questions: QuestionItem[];
  failed: boolean;
}

const EMPTY_POOL: Pool = { key: '', attempt: 0, questions: [], failed: false };

export function useQuestionPool(lessons: number[]): {
  questions: QuestionItem[];
  loading: boolean;
  error: boolean;
  retry: () => void;
} {
  const [pool, setPool] = useState<Pool>(EMPTY_POOL);
  const [attempt, setAttempt] = useState(0);
  const key = [...lessons].sort((a, b) => a - b).join(',');

  useEffect(() => {
    let alive = true;
    const nums = key.length === 0 ? [] : key.split(',').map(Number);
    if (nums.length === 0) {
      Promise.resolve().then(() => {
        if (alive) setPool({ key, attempt, questions: [], failed: false });
      });
      return () => {
        alive = false;
      };
    }
    Promise.all([loadLessons(nums), loadVocabMap(nums), loadDrills(Math.max(...nums)), import('./questions.ts')])
      .then(([lessonData, vocabMap, drills, { generateQuestions }]) => {
        if (!alive) return;
        setPool({ key, attempt, questions: generateQuestions(lessonData, vocabMap, drills.items), failed: false });
      })
      .catch(() => {
        if (alive) setPool({ key, attempt, questions: [], failed: true });
      });
    return () => {
      alive = false;
    };
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return {
    questions: pool.questions,
    loading: pool.key !== key || pool.attempt !== attempt,
    error: pool.failed && pool.key === key && pool.attempt === attempt,
    retry,
  };
}

export function useJapaneseVoice(): boolean | null {
  const [hasVoice, setHasVoice] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    hasJapaneseVoice().then((ok) => {
      if (alive) setHasVoice(ok);
    });
    return () => {
      alive = false;
    };
  }, []);
  return hasVoice;
}

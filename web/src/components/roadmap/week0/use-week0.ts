'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { loadDrills } from '@/lib/catalogs';
import { db } from '@/lib/db';
import { loadLessons, loadVocabMap } from '@/lib/lessons';
import type { Day } from '@/lib/roadmap-contract';
import { dayInZone } from '@/lib/roadmap-integration';
import { hasJapaneseVoice } from '@/lib/tts';
import { availableTestCounts, doneDays, recordVocabDone, type TestCounts, type Week0Task } from '@/lib/week0';
import { WEEK0_LAST_LESSON, type CoreWord } from '@/lib/week0-core';
import { readWeek0, serverWeek0, subscribeWeek0, updateWeek0, type Week0State } from '@/lib/week0-storage';
import coreFile from '@/data/roadmap/week0-core.json';
import type { Lesson, VocabWord } from '@/types';

export const CORE: readonly CoreWord[] = (coreFile as { words: CoreWord[] }).words;
export const WEEK0_LESSONS = Array.from({ length: WEEK0_LAST_LESSON }, (_, i) => i + 1);

export const useWeek0 = (): Week0State => useSyncExternalStore(subscribeWeek0, readWeek0, serverWeek0);

export function useWeek0Done(state: Week0State, zone: string): Map<string, Day> | undefined {
  const done = useLiveQuery(async () => {
    const { result, tasks, launches, manual, vocabDone } = state;
    if (!result) return new Map<string, Day>();
    const ids = [...new Set(tasks.filter(t => t.kind === 'vocab').flatMap(t => t.targetIds))];
    const items = await db.reviewItems.bulkGet(ids);
    const reviewedAt = new Map(items.flatMap(i => (i ? [[i.targetId, i.updatedAt] as const] : [])));
    const launched = Object.entries(launches);
    const sessions = await db.practiceSessions.bulkGet(launched.map(([, sid]) => sid));
    const sessionAt = new Map(launched.flatMap(([taskId], i) => (sessions[i] ? [[taskId, sessions[i]!.createdAt] as const] : [])));
    return doneDays({ tasks, completedAt: result.completedAt, reviewedAt, sessionAt, manual, vocabDone, dayOf: iso => dayInZone(new Date(iso), zone) });
  }, [state, zone]);

  useEffect(() => {
    const sessionId = state.result?.sessionId;
    if (!sessionId || !done) return;
    if (!recordVocabDone(state.tasks, done, state.vocabDone)) return;
    updateWeek0(s => {
      if (s.result?.sessionId !== sessionId) return s;
      const merged = recordVocabDone(s.tasks, done, s.vocabDone);
      return merged ? { ...s, vocabDone: merged } : s;
    });
  }, [state.result?.sessionId, state.tasks, state.vocabDone, done]);

  return done;
}

export type Week0Data = {
  vocab: Map<number, VocabWord[]>; lessons: Lesson[]; hasVoice: boolean; counts: TestCounts;
  particles: Readonly<Record<string, string>>;
};

export function useWeek0Data(): { data: Week0Data | null; failed: boolean; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [slot, setSlot] = useState<{ attempt: number; data: Week0Data | null; failed: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([loadVocabMap(WEEK0_LESSONS), loadLessons(WEEK0_LESSONS), hasJapaneseVoice(), loadDrills(Math.max(...WEEK0_LESSONS)), import('@/lib/questions')])
      .then(([vocab, lessons, hasVoice, drills, { PARTICLE_ROMAJI, generateQuestions }]) => {
        if (!live) return;
        const counts = availableTestCounts({ pool: generateQuestions(lessons, vocab, drills.items), hasVoice });
        const particles = Object.fromEntries(Object.entries(PARTICLE_ROMAJI).map(([jp, ro]) => [ro, jp]));
        setSlot({ attempt, data: { vocab, lessons, hasVoice, counts, particles }, failed: false });
      })
      .catch(() => { if (live) setSlot({ attempt, data: null, failed: true }); });
    return () => { live = false; };
  }, [attempt]);
  const current = slot?.attempt === attempt ? slot : null;
  return { data: current?.data ?? null, failed: !!current?.failed, retry: () => setAttempt(n => n + 1) };
}

export function wordOf(data: Week0Data, targetId: string): VocabWord | undefined {
  return data.vocab.get(Number(targetId.slice(6, 8)))?.[Number(targetId.slice(9)) - 1];
}

export function grammarLabel(data: Week0Data | null, targetId: string): string {
  if (targetId.startsWith('particle-')) return 'Trợ từ ' + (data?.particles[targetId.slice(9)] ?? targetId.slice(9));
  const lesson = data?.lessons.find(l => l.number === Number(targetId.slice(8, 10)));
  return lesson?.grammar[Number(targetId.slice(11)) - 1]?.title.vi ?? targetId;
}

export function taskTitle(task: Week0Task): string {
  switch (task.kind) {
    case 'vocab': return `Ôn ${task.targetIds.length} từ bài ${task.lesson}`;
    case 'grammar': return `Ngữ pháp bài ${task.lesson}`;
    case 'reading': return `Đọc kanji bài ${task.lesson}`;
    case 'listening': return `Nghe hiểu bài ${task.lesson}`;
    case 'recheck': return 'Kiểm tra lại từ cần ôn';
  }
}

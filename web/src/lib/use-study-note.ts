import { useEffect, useState } from 'react';
import { loadLesson, loadVocab } from '@/lib/lessons';

export type StudySource = { kind: 'grammar'; lesson: number; grammarId: string } | { kind: 'vocab'; lesson: number; wordId: string };

export function useStudyNote(source: StudySource | null): string | undefined {
  const [loaded, setLoaded] = useState<{ key: string; note?: string } | null>(null);
  const kind = source?.kind;
  const lesson = source?.lesson;
  const id = source ? (source.kind === 'grammar' ? source.grammarId : source.wordId) : '';
  const key = `${kind}:${lesson}:${id}`;
  useEffect(() => {
    if (!kind || lesson === undefined) return;
    let active = true;
    const load = kind === 'grammar'
      ? loadLesson(lesson).then((data) => data.grammar.find((point) => point.id === id)?.explanation.vi)
      : loadVocab(lesson).then((words) => {
          const word = words.find((entry) => entry.id === id);
          return word && `${word.word} nghĩa là “${word.meaning.vi}”.`;
        });
    load.catch(() => undefined).then((note) => { if (active) setLoaded({ key: `${kind}:${lesson}:${id}`, note }); });
    return () => { active = false; };
  }, [kind, lesson, id]);
  return loaded?.key === key ? loaded.note : undefined;
}

import { notFound } from 'next/navigation';
import { VocabWorkEntry } from '@/components/roadmap/bridge/VocabWorkEntry';
import { loadHanvietGuesses } from '@/lib/hanviet-guess';
import { AVAILABLE_LESSONS, loadLesson, loadVocab, parseLessonNumber } from '@/lib/lessons';

export function generateStaticParams() {
  return AVAILABLE_LESSONS.map((so) => ({ so: String(so) }));
}

export default async function LessonVocabularyPage({
  params,
}: {
  params: Promise<{ so: string }>;
}) {
  const { so } = await params;
  const lessonNumber = parseLessonNumber(so);
  if (lessonNumber === null) notFound();

  const lesson = await loadLesson(lessonNumber);
  const words = await loadVocab(lessonNumber);
  const examples = lesson.grammar.flatMap((point) => point.examples);

  return (
    <VocabWorkEntry
      key={lessonNumber}
      lessonNumber={lessonNumber}
      lessonTitle={lesson.title.vi}
      words={words}
      examples={examples}
      guesses={await loadHanvietGuesses(lessonNumber)}
    />
  );
}

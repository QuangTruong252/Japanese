import { notFound } from 'next/navigation';
import { LessonSetHub } from '@/components/lesson-set/LessonSetHub';
import { LinkedWorkEntry } from '@/components/roadmap/bridge/LinkedWorkEntry';
import { AVAILABLE_N5_LESSONS, parseLessonNumber } from '@/lib/lessons';

export function generateStaticParams() {
  return AVAILABLE_N5_LESSONS.map((so) => ({ so: String(so) }));
}

export default async function LessonSetPage({ params }: { params: Promise<{ so: string }> }) {
  const { so } = await params;
  const lessonNumber = parseLessonNumber(so);
  if (lessonNumber === null) notFound();

  return (
    <LinkedWorkEntry block lesson={lessonNumber} path={`/hoc/${lessonNumber}/bai-tap`}>
      <LessonSetHub key={lessonNumber} lesson={lessonNumber} />
    </LinkedWorkEntry>
  );
}

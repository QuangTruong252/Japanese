import { loadLessonSummaries } from '@/lib/lessons';
import { LessonGrid } from '@/components/LessonGrid';

export default async function HocPage() {
  const summaries = await loadLessonSummaries();
  return <LessonGrid summaries={summaries} />;
}

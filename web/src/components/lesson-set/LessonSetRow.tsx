'use client';

import { FeatureIcon } from '@/components/FeatureIcon';
import { ListRow } from '@/components/PaperKit';
import { lessonSetHref } from '@/lib/lesson-set-core';
import { useLessonSet } from './useLessonSet';

/** Lối vào màn Bài tập ở trang bài học; chữ phụ chỉ hiện sau khi biết bài có mấy phần. */
export function LessonSetRow({ lesson }: { lesson: number }) {
  const { ready, done, parts } = useLessonSet(lesson);
  return (
    <ListRow
      href={lessonSetHref(lesson)}
      icon={<FeatureIcon name="practice" />}
      title={`Bài tập bài ${lesson}`}
      detail={ready ? `${done}/${parts.length} phần` : undefined}
    />
  );
}

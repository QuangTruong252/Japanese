'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { ListRow } from '@/components/PaperKit';
import { FeatureIcon } from '@/components/FeatureIcon';
import { db } from '@/lib/db';
import { dayInZone } from '@/lib/roadmap-integration';
import { weekOf } from '@/lib/roadmap-progress';
import { useDueClock } from '@/lib/use-due-clock';

/** Lối vào Lộ trình từ Cá nhân: tự kiểm tra tuần hiện tại khi đã tham gia, nếu chưa thì chỉ là lời mời khám phá. */
export function RoadmapProfileLink() {
  const now = useDueClock();
  const rows = useLiveQuery(() => db.roadmapEnrollments.toArray(), [], undefined);
  if (rows === undefined) return null;
  const enrollment = rows.find(e => e.state !== 'ended') ?? rows[0];
  const className = 'md:col-span-2 lg:col-span-12';
  if (!enrollment) {
    return <ListRow href="/lo-trinh" icon={<FeatureIcon name="lesson" />} title="Lộ trình JLPT N4" detail="Xem lịch 48 tuần" className={className} />;
  }
  const week = enrollment.state === 'ended' ? null : weekOf(enrollment, dayInZone(now, enrollment.zone));
  return (
    <ListRow
      href={week ? '/lo-trinh/tuan/' + week + '/tong-ket' : '/lo-trinh'}
      icon={<FeatureIcon name="lesson" />}
      title={week ? 'Tự kiểm tra tuần ' + week : 'Lộ trình JLPT N4'}
      detail={week ? 'Lộ trình JLPT N4' : enrollment.state === 'ended' ? 'Đã kết thúc' : 'Xem lịch'}
      className={className}
    />
  );
}

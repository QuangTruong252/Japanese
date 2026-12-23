import { resolveDashboardCta } from './dashboard-cta.ts';
import type { Day } from './roadmap-contract.ts';

type Activity = [title: string, href: string, detail?: string];

/** Gợi ý học tự do trước tuần 1, không tạo thẻ hay xác nhận thay người học. */
const calendar: Record<Day, Activity[]> = {
  '2026-12-21': [
    ['Bài 13 · Nghe “Hẹn đi bơi cuối tuần”', '/hoc/13#dialogue-l13-puuru-0',
      'Nghe lại, nhắc từng câu rồi tự nói về kế hoạch cuối tuần trong 30 giây'],
  ],
  '2026-12-22': [
    ['Bài 13 · Nghe “Gọi món ở quán ăn” và tập nói cả hai vai', '/hoc/13#dialogue-l13-chuumon-0'],
    ['Làm bài tập bài 13, đánh dấu câu chưa chắc', '/hoc/13/bai-tap'],
  ],
  '2026-12-23': [
    ['Bài 13 · Làm lại câu sai', '/hoc/13/bai-tap'],
    ['Nghe lại hai hội thoại không nhìn lời, nói lại ý chính', '/hoc/13#hoi-thoai'],
  ],
  '2026-12-24': [
    ['Bài 14 · Từ 1–7 và 22–29, đọc cả kanji', '/hoc/14#tu-vung'],
    ['Phân loại ba nhóm động từ', '/hoc/14/ngu-phap/grupos-verbos'],
  ],
  '2026-12-25': [
    ['Bài 14 · Từ 8–14 và 30–37, đọc cả kanji', '/hoc/14#tu-vung'],
    ['Chia 14 động từ đầu sang thể て', '/hoc/14/ngu-phap/forma-te'],
  ],
  '2026-12-26': [
    ['Bài 14 · Từ 15–21 và 38–45, đọc cả kanji', '/hoc/14#tu-vung'],
    ['Luyện thể て với cả 21 động từ', '/hoc/14/ngu-phap/forma-te'],
  ],
  '2026-12-27': [['Nghỉ hoặc học bù phần còn thiếu của bài 14', '/hoc/14']],
  '2026-12-28': [
    ['Bài 14 · Tập nhờ vả với てください và cách mở lời nhẹ nhàng', '/hoc/14#ngu-phap'],
    ['Tả hành động đang diễn ra với ています', '/hoc/14/ngu-phap/te-imasu'],
  ],
  '2026-12-29': [
    ['Bài 14 · Đề nghị giúp đỡ với ましょうか', '/hoc/14/ngu-phap/mashou-ka'],
    ['Mô tả hiện tượng với N が V, tự đặt câu cho từng mẫu', '/hoc/14/ngu-phap/ga-fenomeno'],
  ],
  '2026-12-30': [
    ['Bài 14 · Nghe “Chỉ đường trên taxi” và “Cùng học với thầy”, tập đổi vai', '/hoc/14#hoi-thoai'],
    ['Làm bài tập bài 14', '/hoc/14/bai-tap'],
  ],
  '2026-12-31': [
    ['Bài 14 · Tự kiểm tra 36/45 từ và chia thể て cho 21 động từ', '/hoc/14#tu-vung'],
    ['Chữa câu sai, nói 30 giây với mẫu vừa học', '/hoc/14/bai-tap'],
  ],
};

export function decemberActivities(day: Day): Activity[] {
  return calendar[day] ?? [];
}

export type BeforeAction = { title: string; detail?: string; href: string; label: string };

/**
 * Việc chính và các việc còn lại trước ngày bắt đầu: thẻ đến hạn, rồi việc của lịch.
 * `primary` null khi không còn gì, lúc đó việc chính là bài đang học.
 */
export function pickBeforeStart({ day, dueCount, hasPracticeDraft }: {
  day: Day; dueCount: number; hasPracticeDraft: boolean;
}): { primary: BeforeAction | null; rest: Activity[] } {
  const activities = decemberActivities(day);
  if (dueCount > 0) {
    // Vào thẳng phiên khi đang có nháp sẽ ghi đè nháp, nên dùng chung luật với trang chủ cũ.
    const { reviewHref } = resolveDashboardCta({ isNewUser: false, activeLessonNum: 1, hasPracticeDraft });
    return { primary: { title: 'Ôn tập đến hạn', detail: dueCount + ' mục', href: reviewHref, label: 'Bắt đầu' }, rest: activities };
  }
  const [first, ...rest] = activities;
  return { primary: first ? { title: first[0], href: first[1], detail: first[2], label: 'Bắt đầu' } : null, rest };
}

export function lessonAction(lesson: number, lessonTitle: string): BeforeAction {
  const { href, ctaText } = resolveDashboardCta({ isNewUser: false, activeLessonNum: lesson });
  return { title: 'Bài ' + lesson + ' · ' + lessonTitle, href, label: ctaText };
}

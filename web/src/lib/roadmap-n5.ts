import type { Bundle, BundleDay, BundleTask } from './roadmap-plan.ts';
import { lessonWeekDays } from './roadmap-n5-weeks.ts';

/** Việc kiểm tra bài 1–14 của thứ Hai tuần 1; Hôm nay tự đánh dấu xong khi đã có kết quả thật. */
export const WEEK1_TEST_ID = 'w01-test';

// Tuần 13: năm buổi theo nhóm bài, thứ Bảy tự kiểm tra, Chủ nhật giữ lịch nghỉ hoặc thi thử.
const march = ['1–5', '6–10', '11–15', '16–20', '21–25'];
const timedParts = [
  ['vocab', 'Phần thi từ vựng, bấm giờ', 'Làm phần từ vựng của bài tập tổng hợp và tự bấm giờ. Ghi số phút và câu làm chậm.'],
  ['grammar', 'Phần thi ngữ pháp, bấm giờ', 'Làm phần ngữ pháp của bài tập tổng hợp và tự bấm giờ. Ghi số phút và câu làm chậm.'],
  ['reading', 'Phần thi đọc, bấm giờ', 'Đọc một bài đọc chưa đọc trong Luyện đọc và trả lời câu hỏi, tự bấm giờ.'],
  ['listening', 'Phần thi nghe, bấm giờ', 'Làm phần nghe hiểu của bài tập tổng hợp, tự bấm giờ, mỗi mục nghe một lần.'],
  ['fix', 'Chữa lỗi các phần thi, bấm giờ', 'Làm lại câu sai của bốn phần thi trong tuần, tự bấm giờ, và ghi ba điểm cần luyện thêm.'],
] as const;

/**
 * Tuần 1 (tuần ôn bài 1–14). Chỉ có việc cố định: kiểm tra (T2), ôn thẻ đến hạn (T3–T6) và buổi T7.
 * Phần ôn theo kết quả là hàng đợi riêng trên Hôm nay (week0.ts), không phải việc của lộ trình, nên phút
 * bắt buộc ở đây thấp hơn ngân sách ngày: phần còn lại dành cho hàng đợi đó.
 */
function firstWeekDays(days: BundleDay[], texts: string[]): BundleDay[] {
  const task = (id: string, kind: BundleTask['kind'], title: string, minutes: number, details: string, optional = false): BundleTask =>
    ({ id: 'w01-' + id, kind, title, minutes, text: texts.push(details) - 1, ...(optional ? { optional: true as const } : {}) });
  const dayOf = (i: number, tasks: BundleTask[]): BundleDay => {
    const minutes = tasks.reduce((n, t) => n + (t.optional ? 0 : t.minutes), 0);
    return { date: days[i].date, type: 'review', minutes, tasks };
  };
  return days.map((day, i) => {
    if (i === 6) return day;
    if (i === 0) {
      return dayOf(i, [task('test', 'exercise', 'Kiểm tra bài 1–14', 35,
        'Mở Kiểm tra bài 1–14 (trong Lộ trình): quét từ cốt lõi rồi làm bài kiểm tra. Đã làm trước ngày này thì app tự đánh dấu xong, làm lại tùy ý.')]);
    }
    if (i < 5) {
      return dayOf(i, [task('due-' + i, 'anki', 'Ôn thẻ đến hạn', 15, 'Ôn các thẻ đến hạn trong app.')]);
    }
    return dayOf(i, [
      task('final-exercise', 'exercise', 'Bài tập tổng hợp bài 1–14', 20,
        'Làm 20 câu trong Luyện tập, Bài tập, tự bấm giờ. Che đáp án và đánh dấu câu chưa chắc.'),
      task('final-fix', 'review', 'Chữa lỗi và chọn phần cần ôn lại', 25,
        'Làm lại câu sai và ghi ba điểm cần luyện thêm. Ưu tiên lỗi lặp lại.'),
      task('final-roleplay', 'speaking', 'Đóng vai hội thoại bài 13–14', 20,
        'Chọn hai hội thoại khó nhất ở bài 13 và 14, nghe không nhìn lời rồi nhắc lại và đổi vai.', true),
      task('final-dictation', 'listening', 'Nghe mỗi ngày', 10, 'Chép 5 câu trong Nghe mỗi ngày.', true),
    ]);
  });
}

function marchDays(week: number, days: BundleDay[], texts: string[]): BundleDay[] {
  return days.map((day, i) => {
    if (i === 6) return day;
    const tasks: BundleTask[] = [];
    const add = (title: string, minutes: number, details: string) => {
      tasks.push({
        id: 'w' + String(week).padStart(2, '0') + '-review-' + i + '-' + tasks.length,
        kind: 'review', title, minutes, text: texts.push(details) - 1,
      });
    };
    if (i === 5) {
      add('Tự kiểm tra tổng hợp N5', 45, 'Làm bài tập trộn các nhóm bài đã ôn trong tuần. Che đáp án và đánh dấu câu chưa chắc.');
      add('Nghe và nói lại hội thoại', 25, 'Chọn hai hội thoại khó nhất tuần. Nghe không nhìn lời, kể lại ý chính rồi đổi vai.');
      add('Chữa lỗi và chọn phần cần ôn lại', 20, 'Làm lại câu sai và ghi ba điểm cần luyện thêm. Ưu tiên lỗi lặp lại.');
    } else {
      const group = 'bài ' + march[i];
      const due = day.tasks.find(t => t.kind === 'anki');
      if (due) tasks.push(due);
      const minutes = (day.minutes - (due?.minutes ?? 0)) / 3;
      add('Từ vựng và kanji ' + group, minutes, 'Nhìn nghĩa tiếng Việt, nói lại từ và đọc kanji trong từ. Đánh dấu từ còn nhầm.');
      add('Ngữ pháp ' + group, minutes, 'Chọn một mẫu khó ở mỗi bài, tự đặt câu và đối chiếu với ví dụ.');
      // Mỗi ngày một phần thi bấm giờ tay, để quen nhịp làm bài trước buổi thi thử.
      const [part, title, details] = timedParts[i];
      add(title, minutes, details);
      tasks[tasks.length - 1].id = 'w' + String(week).padStart(2, '0') + '-review-' + i + '-timed-' + part;
    }
    return { date: day.date, type: 'review', minutes: day.minutes, tasks };
  });
}

/** Giữ lịch thi và ngày nghỉ tại chỗ, chỉ dịch phần học bài mới 15–25. */
export function januaryPlan(base: Bundle): Bundle {
  const texts = [...base.texts];
  const summary = 'Ôn bài 1–14, học bài 15–25';
  const weeks = base.weeks.map(w => {
    if (w.phase !== 'n5') return w;
    if (w.week === 1) return { ...w, lesson: null, type: 'review' as const, days: firstWeekDays(w.days, texts) };
    if (w.week === 13) return { ...w, lesson: null, type: 'review' as const, days: marchDays(w.week, w.days, texts) };
    const next = base.weeks[w.week];
    return { ...w, lesson: next.lesson, days: lessonWeekDays({ ...w, lesson: next.lesson }, next, texts) };
  });
  return {
    ...base, title: 'Lộ trình JLPT N4 · ' + summary + ' và tiếp tục đến bài 50',
    phases: base.phases.map(p => p.id === 'n5' ? { ...p, summary } : p), texts, weeks,
  };
}

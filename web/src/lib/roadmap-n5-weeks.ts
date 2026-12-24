import type { BundleDay, BundleTask, BundleWeek } from './roadmap-plan.ts';

const DAY = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Ngày 27/03 (thứ Bảy tuần 12): thi thử rút gọn thay cho phần đọc và nghe tự do. */
export const MINI_MOCK_WEEK = 12;

/**
 * Khung ngày học của tuần 2–12 (bài 15–25): đọc hiểu, nghe, nói và tốc độ làm bài có chỗ riêng trong 60/90 phút.
 * Ôn thẻ, từ vựng và kanji (thứ Hai, thứ Ba) giữ như lịch gốc; các ngày còn lại viết lại.
 * Việc nằm trong trung tâm Bài tập dùng kind `exercise` để vào được link có sẵn của catalog. Nghe mỗi ngày và
 * Luyện đọc là trang tự do, không có link theo bài, nên đi kind `review` / `reading` (tự xác nhận).
 */
export function lessonWeekDays(week: BundleWeek, src: BundleWeek, texts: string[]): BundleDay[] {
  const ww = String(week.week).padStart(2, '0');
  const prev = week.lesson ? week.lesson.review : 0;
  const idOf = (i: number, name: string) => `w${ww}-${DAY[i]}-${name}`;
  const make = (i: number, name: string, kind: BundleTask['kind'], title: string, minutes: number, details: string,
    extra: Partial<BundleTask> = {}): BundleTask =>
    ({ id: idOf(i, name), kind, title, minutes, text: texts.push(details) - 1, ...extra });
  const optional = (i: number, name: string, kind: BundleTask['kind'], title: string, minutes: number, details: string) =>
    make(i, name, kind, title, minutes, details, { optional: true });
  // Việc gốc giữ nguyên nội dung, chỉ đổi id theo tuần này (và phút khi cần).
  const keep = (i: number, kind: BundleTask['kind'], minutes?: number): BundleTask => {
    const t = src.days[i].tasks.find(x => x.kind === kind)!;
    return { ...t, id: t.id.replace(/^w\d+/, 'w' + ww), ...(minutes ? { minutes } : {}) };
  };

  const dictation = (i: number) => optional(i, 'extra-dictation', 'review', 'Nghe mỗi ngày (thêm)', 10,
    'Chép 5 câu trong Nghe mỗi ngày. Việc thêm: hôm nào bận thì bỏ qua, không thành nợ.');
  const reading = (i: number, minutes: number) => optional(i, 'extra-reading', 'reading', 'Luyện đọc thêm', minutes,
    'Chọn một bài đọc chưa đọc trong Luyện đọc và đọc không nhìn dịch. Việc thêm: hôm nào bận thì bỏ qua, không thành nợ.');
  const roleplay = (i: number) => optional(i, 'extra-roleplay', 'speaking', 'Đóng vai lại hội thoại (thêm)', 15,
    'Chọn lại một hội thoại đã đóng vai, nghe không nhìn lời, nhắc lại rồi đổi vai. Việc thêm: hôm nào bận thì bỏ qua, không thành nợ.');

  const minutesOf = (tasks: BundleTask[]) => tasks.reduce((n, t) => n + (t.optional ? 0 : t.minutes), 0);
  return week.days.map((day, i): BundleDay => {
    if (i === 6) return day;
    const s = src.days[i];
    let tasks: BundleTask[];
    if (i === 0) tasks = [keep(0, 'anki'), keep(0, 'vocab'), keep(0, 'kanji'), dictation(0)];
    else if (i === 1) tasks = [keep(1, 'anki'), keep(1, 'vocab'), keep(1, 'kanji'), reading(1, 15)];
    else if (i === 2) {
      tasks = [
        keep(2, 'anki'), keep(2, 'grammar', 25),
        make(2, 'translation', 'exercise', 'Dịch câu bài ' + week.lesson?.number, 10,
          'Vào Bài tập của bài, làm phần Dịch câu (5 câu). Tự dịch trước rồi mới xem đáp án.'),
        make(2, 'reading', 'exercise', 'Đọc hiểu bài ' + week.lesson?.number, 10,
          'Vào Bài tập của bài, làm phần Đọc hiểu. Đọc một lượt không nhìn dịch rồi trả lời.'),
        dictation(2),
      ];
    } else if (i === 3) {
      tasks = [
        keep(3, 'anki'),
        make(3, 'dialogue', 'listening', 'Nghe hội thoại và nhại theo', 10,
          'Nghe hội thoại của bài không nhìn lời, rồi nhắc lại theo từng câu (shadowing).'),
        make(3, 'comprehension', 'exercise', 'Nghe hiểu bài ' + week.lesson?.number, 10,
          'Vào Bài tập của bài, làm phần Nghe hiểu.'),
        make(3, 'roleplay', 'speaking', 'Đóng vai hội thoại bài ' + week.lesson?.number, 15,
          'Đóng vai cả hai bên của một hội thoại trong bài, rồi đổi vai.'),
        make(3, 'work-talk', 'speaking', 'Tự nói một tình huống công việc', 10,
          'Dùng mẫu câu của bài để tự nói một tình huống trong công ty, khoảng 30 giây. Ghi âm bằng điện thoại nếu muốn nghe lại.'),
        roleplay(3),
      ];
    } else if (i === 4) {
      tasks = [
        keep(4, 'anki'),
        make(4, 'exercise', 'exercise', 'Bài tập bài ' + week.lesson?.number, 15,
          'Làm một phần Bài tập của bài mà bạn chưa chắc nhất, rồi chữa lại câu sai.'),
        make(4, 'checkpoint', 'exercise', 'Kiểm tra chốt bài ' + week.lesson?.number + ' (bấm giờ)', 15,
          'Làm Kiểm tra chốt bài, 12 câu, đạt từ 80%. Chú ý số giây mỗi câu ở màn kết quả và cố giữ đều.'),
        make(4, 'prev-listening', 'exercise', 'Nghe hiểu bài ' + prev, 15,
          'Vào Bài tập của bài trước, làm lại phần Nghe hiểu để giữ tai quen.', { previous: true }),
        reading(4, 20),
      ];
    } else {
      const mini = week.week === MINI_MOCK_WEEK;
      const review = mini
        ? [make(5, 'mini-mock', 'review', 'Thi thử rút gọn 40 phút', 40,
            'Ba phần liền không dừng, tự canh giờ: bài tập tổng hợp 20 câu bài 1–25, 2 bài đọc, 6 mục nghe hiểu. Ghi giây mỗi câu và phần làm chậm nhất.')]
        : [
            make(5, 'dictation', 'review', 'Nghe mỗi ngày', 10, 'Chép 5 câu trong Nghe mỗi ngày.'),
            make(5, 'reading', 'reading', 'Luyện đọc', 20,
              'Chọn một bài đọc chưa đọc trong Luyện đọc và đọc không nhìn dịch. Ghi từ chưa chắc.'),
          ];
      const selfcheck = s.tasks.find(t => t.kind === 'selfcheck')!;
      const plan = s.tasks.find(t => t.kind === 'plan')!;
      tasks = [
        ...review,
        make(5, 'roleplay', 'speaking', 'Đóng vai lại hai hội thoại khó nhất', mini ? 10 : 20,
          'Đóng vai lại hai hội thoại khó nhất trong tuần. Bấm Thu ở lượt của bạn nếu muốn nghe lại cạnh giọng mẫu.'),
        { ...selfcheck, id: selfcheck.id.replace(/^w\d+/, 'w' + ww), minutes: 30 },
        { ...plan, id: plan.id.replace(/^w\d+/, 'w' + ww), minutes: 10 },
      ];
    }
    return { ...s, date: day.date, minutes: minutesOf(tasks), tasks };
  });
}

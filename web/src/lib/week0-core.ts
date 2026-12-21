/**
 * Từ "cốt lõi" của bài 1–12 cho Tuần 0. Không có dữ liệu tần suất, nên coi một từ là cốt lõi khi lộ trình sẽ gặp lại
 * nó: được dùng trong bài tập, nghe hoặc đọc của bài 13 trở đi, hoặc là câu giao tiếp (expression) có trong hội thoại
 * bài 1–12. Từ còn lại (tên đồ vật, địa danh riêng của từng bài) sai cũng không tính là lỗ hổng.
 */

export const WEEK0_LAST_LESSON = 12;

export type CoreWord = { targetId: string; lesson: number; id: string; uses: number };

type VocabFile = { lesson: number; words: readonly { id: string; type: string }[] };
type Tagged = { lesson: number; vocabIds?: readonly string[] };
type Passage = { vocabUsed: readonly { id: string }[]; coverage: { vocab: { byLesson: Record<string, number> } } };
type LessonDialogues = { number: number; dialogues: readonly { lines: readonly { vocabIds?: readonly string[] }[] }[] };

// Đọc hiểu ghi từ dạng `1:sensei`, bài tập và nghe ghi `sensei`.
const bare = (id: string) => id.slice(id.indexOf(':') + 1);
const pad2 = (n: number) => String(n).padStart(2, '0');

export function computeWeek0Core(input: {
  vocab: readonly VocabFile[];
  tagged: readonly Tagged[];
  passages: readonly Passage[];
  lessons: readonly LessonDialogues[];
}): CoreWord[] {
  const later = new Map<string, number>();
  const bump = (id: string) => later.set(bare(id), (later.get(bare(id)) ?? 0) + 1);
  for (const item of input.tagged) if (item.lesson > WEEK0_LAST_LESSON) item.vocabIds?.forEach(bump);
  for (const p of input.passages) {
    const last = Math.max(...Object.keys(p.coverage.vocab.byLesson).map(Number));
    if (last > WEEK0_LAST_LESSON) p.vocabUsed.forEach(v => bump(v.id));
  }
  const spoken = new Set(input.lessons
    .filter(l => l.number <= WEEK0_LAST_LESSON)
    .flatMap(l => l.dialogues.flatMap(d => d.lines.flatMap(line => (line.vocabIds ?? []).map(bare)))));

  const out: CoreWord[] = [];
  for (const file of [...input.vocab].sort((a, b) => a.lesson - b.lesson)) {
    if (file.lesson > WEEK0_LAST_LESSON) continue;
    file.words.forEach((w, i) => {
      const uses = later.get(w.id) ?? 0;
      if (uses > 0 || (w.type === 'expression' && spoken.has(w.id))) {
        // Cùng khuôn targetId của lịch ôn: số thứ tự trong file từ vựng của bài.
        out.push({ targetId: `vocab-${pad2(file.lesson)}-${pad2(i + 1)}`, lesson: file.lesson, id: w.id, uses });
      }
    });
  }
  return out;
}

export const renderWeek0Core = (words: readonly CoreWord[]): string =>
  '{"version":1,"words":[\n' + words.map(w => JSON.stringify(w)).join(',\n') + '\n]}\n';

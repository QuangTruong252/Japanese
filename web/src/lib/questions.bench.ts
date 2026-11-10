// Đo thời gian sinh câu hỏi, chạy riêng tuần tự: `pnpm bench`. Không nằm trong `pnpm test` vì thời gian đo theo tải máy
// và lịch CPU của cả bộ test, nên một lần đo đơn lẻ đỏ chập chờn mà không chứng minh hồi quy.
import { AVAILABLE_N5_LESSONS, loadLessons, loadVocabMap } from './lessons.ts';
import { clearQuestionsCache, generateQuestions } from './questions.ts';

const BUDGET_MS = 100;
const RUNS = 11;
const LESSONS = [1, 2, 3, 4, 5].filter((n) => AVAILABLE_N5_LESSONS.includes(n));

const lessons = await loadLessons(LESSONS);
const vocab = await loadVocabMap(LESSONS);

// Mỗi lượt xóa cache để thật sự chạy nhánh sinh; lượt đầu là khởi động (JIT, regex) nên bỏ khỏi thống kê.
const run = () => {
  clearQuestionsCache();
  const start = performance.now();
  const count = generateQuestions(lessons, vocab).length;
  return { ms: performance.now() - start, count };
};
run();
const samples = Array.from({ length: RUNS }, run);
const sorted = samples.map((s) => s.ms).sort((a, b) => a - b);
const median = sorted[Math.floor(sorted.length / 2)]!;
console.log(`sinh câu hỏi bài ${LESSONS.join(',')}: ${samples[0]!.count} câu; median ${median.toFixed(1)}ms, min ${sorted[0]!.toFixed(1)}ms, max ${sorted.at(-1)!.toFixed(1)}ms (ngân sách median ${BUDGET_MS}ms)`);
if (median >= BUDGET_MS) {
  console.error('Vượt ngân sách.');
  process.exit(1);
}

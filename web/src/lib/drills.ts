import type { Lesson, MatchingPair, QuestionItem } from '../types/index.ts';
import type { Drill, FillDrill, MatchDrill, OrderDrill, ReadingDrill } from '../types/drills.ts';
import { DRILLS } from './drills-data.ts';
import { parseFurigana } from './japanese.ts';
import { shuffle } from './practice.ts';
import { PARTICLE_ROMAJI } from './questions.ts';

/** Câu bài tập kiểu sách mang id `drill-*`; chỉ phần "Trợ từ & câu" của Bài tập bài N được lấy chúng. */
export const isDrill = (q: { id: string }): boolean => q.id.startsWith('drill-');

/** Câu đề là kanji, chọn cách đọc: `mc-read-*` của từ vựng và drill `reading` (id `dNN-read-NN`). */
export const isKanjiReading = (q: { id: string }): boolean => q.id.startsWith('mc-read-') || /^drill-d\d+-read-/.test(q.id);

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Số thứ tự điểm ngữ pháp trong bài quyết định targetId `grammar-LL-NN` (cùng khuôn với câu tự sinh). */
function grammarTargetId(lesson: Lesson, grammarId: string | undefined): string {
  const idx = lesson.grammar.findIndex((g) => g.id === grammarId);
  if (idx < 0) throw new Error(`Bài tập thuộc bài ${lesson.number} trỏ tới điểm ngữ pháp không có: ${grammarId}`);
  return `grammar-${pad2(lesson.number)}-${pad2(idx + 1)}`;
}

/** Xáo khối/lựa chọn nhưng không để trùng thứ tự đáp án (trừ khi chỉ có một cách xếp). */
function shuffleAwayFrom(items: string[], rng: () => number): string[] {
  for (let i = 0; i < 10; i++) {
    const out = shuffle(items, rng);
    if (out.some((x, j) => x !== items[j])) return out;
  }
  return shuffle(items, rng);
}

function fillQuestions(d: FillDrill, grammarTarget: string, rng: () => number): QuestionItem[] {
  const fillWith = (text: string, skip: number): string =>
    text.replace(/\{(\d+)\}/g, (_, n: string) => (Number(n) === skip ? '＿＿＿' : d.blanks[Number(n)]?.answer ?? ''));
  return d.blanks.map((blank, i) => {
    const line = d.lines.find((l) => l.jp.includes(`{${i}}`)) ?? d.lines[0]!;
    const answers = [blank.answer, ...(blank.accept ?? [])];
    const promptLines = d.lines.map((l) => ({ speaker: l.speaker, jp: fillWith(l.jp, i) }));
    return {
      id: `drill-${d.id}-${i}`,
      type: 'mc',
      lesson: d.lesson,
      auxiliaryLessons: [d.lesson],
      // Chỗ trống là trợ từ thì tính cho đúng trợ từ đó, cùng nhóm với câu cloze tự sinh.
      targetId: PARTICLE_ROMAJI[blank.answer] ? `particle-${PARTICLE_ROMAJI[blank.answer]}` : grammarTarget,
      prompt: promptLines.map((l) => l.jp).join('\n'),
      promptLines,
      context: 'Chọn từ điền vào chỗ trống',
      options: shuffle(blank.choices, rng),
      answer: answers.length === 1 ? blank.answer : answers,
      explanationJp: fillWith(line.jp, -1),
      explanationVi: [blank.cueVi, line.vi].filter(Boolean).join(' — '),
    };
  });
}

function matchQuestion(d: MatchDrill, grammarTarget: string): QuestionItem {
  const pairs: MatchingPair[] = d.pairs.map((p) => ({ targetId: grammarTarget, jp: p.q.jp, vi: p.a.jp }));
  return {
    id: `drill-${d.id}`,
    type: 'matching',
    lesson: d.lesson,
    auxiliaryLessons: [d.lesson],
    targetId: grammarTarget,
    prompt: 'Nối câu hỏi với câu trả lời',
    context: 'Nối câu hỏi với câu trả lời',
    pairs,
    options: pairs.map((p) => p.vi).sort(),
    answer: pairs.map((p) => p.vi),
  };
}

function orderQuestion(d: OrderDrill, grammarTarget: string, rng: () => number): QuestionItem {
  return {
    id: `drill-${d.id}`,
    type: 'reorder',
    lesson: d.lesson,
    auxiliaryLessons: [d.lesson],
    targetId: grammarTarget,
    prompt: d.vi,
    context: 'Sắp xếp các khối thành câu hoàn chỉnh',
    options: shuffleAwayFrom(d.blocks, rng),
    answer: d.blocks,
    explanationJp: d.jp,
    explanationVi: d.vi,
  };
}

/** Bỏ furigana của đoạn số cần đọc để đề không lộ đáp án; furigana ở phần khác giữ nguyên. */
function hideTargetReading(jp: string, target: string): string {
  const segments = parseFurigana(jp);
  const plain = segments.map((s) => s.base).join('');
  const start = plain.indexOf(target);
  let pos = 0;
  return segments
    .map((s) => {
      const overlaps = pos < start + target.length && pos + s.base.length > start;
      pos += s.base.length;
      return s.ruby && !overlaps ? `${s.base}[${s.ruby}]` : s.base;
    })
    .join('');
}

function readingQuestion(d: ReadingDrill, grammarTarget: string, rng: () => number): QuestionItem {
  return {
    id: `drill-${d.id}`,
    type: 'mc',
    lesson: d.lesson,
    auxiliaryLessons: [d.lesson],
    targetId: grammarTarget,
    prompt: hideTargetReading(d.jp, d.target),
    ...(d.speaker ? { promptLines: [{ speaker: d.speaker, jp: hideTargetReading(d.jp, d.target) }] } : {}),
    context: `Chọn cách đọc của 「${d.target}」`,
    options: shuffle([d.answer, ...d.distractors], rng),
    answer: d.answer,
    explanationJp: d.jp,
    explanationVi: d.vi,
  };
}

/** Đổi từng mục thành câu luyện tập; `fill` nhiều chỗ trống cho ra một câu mỗi chỗ. */
export function drillToQuestions(drill: Drill, lesson: Lesson, rng: () => number = Math.random): QuestionItem[] {
  const target = grammarTargetId(lesson, drill.grammarIds[0]);
  switch (drill.kind) {
    case 'fill': return fillQuestions(drill, target, rng);
    case 'match': return [matchQuestion(drill, target)];
    case 'order': return [orderQuestion(drill, target, rng)];
    case 'reading': return [readingQuestion(drill, target, rng)];
  }
}

/** Câu drill của các bài đang nạp; bài chưa nạp thì bỏ qua vì không có bảng ngữ pháp để gán targetId. */
export function drillQuestions(lessons: Lesson[], drills: Drill[] = DRILLS): QuestionItem[] {
  const byNumber = new Map(lessons.map((l) => [l.number, l]));
  // Điểm ngữ pháp lạ bị bỏ ở đây thay vì ném lỗi làm hỏng cả bể câu hỏi; drills-data.test chặn dữ liệu sai.
  return drills.flatMap((d) => {
    const lesson = byNumber.get(d.lesson);
    if (!lesson) return [];
    if (!lesson.grammar.some((g) => g.id === d.grammarIds[0])) {
      console.warn(`Bỏ bài tập ${d.id}: điểm ngữ pháp "${d.grammarIds[0]}" không thuộc bài ${d.lesson}.`);
      return [];
    }
    return drillToQuestions(d, lesson);
  });
}

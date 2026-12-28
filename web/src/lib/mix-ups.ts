import type { FillDrill } from '../types/drills.ts';
import type { Lesson, QuestionItem } from '../types/index.ts';
import { checkConjugationGroup } from './conjugation.ts';
import { DRILLS } from './drills-data.ts';
import { filterExercises } from './filter.ts';
import { normalizeJapaneseInput, stripFurigana } from './japanese.ts';
import { answerText, shuffle } from './practice.ts';
import { BLANK } from './prompt-lines.ts';
import { CONFUSION_PARTICLES, PARTICLE_ROMAJI, particleChoices } from './questions.ts';
import { validateAnswerHistoryEntry, type AnswerHistoryEntry } from './weak-points.ts';

// File này kéo theo kho câu: màn hình chỉ import kiểu một cách tĩnh, còn hàm thì nạp động.

/** Nhầm đủ số lần trong từng này lượt liên tiếp mới là hay nhầm; vài lần rải rác giữa nhiều lượt đúng thì không. */
const RECENT_ATTEMPTS = 20;
/** Dưới 3 lần, hoặc 3 lần ở cùng một câu, thì dễ chỉ là lỡ tay hay một câu khó. */
const MIN_MISTAKES = 3;
const MIN_SENTENCES = 2;
const QUESTIONS_PER_SIDE = 5;
/** Một bên quá ít câu thì gần như câu nào cũng cùng một đáp án, làm bài không cần nghĩ. */
const MIN_QUESTIONS_PER_SIDE = 3;

/** Kho hiện có quá ít câu một bên (ô chọn của に không có の; đáp án や chỉ có một câu); thêm câu thì test báo để gỡ. */
const ONE_SIDED_PAIRS = ['ni-no', 'to-ya'];

const VERB_PAIR = 'nhom-1-2';
const ADJECTIVE_PAIR = 'tinh-tu-i-na';
const PARTICLES = Object.keys(PARTICLE_ROMAJI);
const PARTICLE_BY_TARGET = new Map(PARTICLES.map((p) => [`particle-${PARTICLE_ROMAJI[p]}`, p]));
const FILL_DRILLS = new Map(
  DRILLS.filter((d): d is FillDrill => d.kind === 'fill').map((d) => [`drill-${d.id}${d.blanks.length === 1 ? '-0' : ''}`, d]),
);

type Side = 0 | 1;

export interface MixUp {
  /** Dùng trong URL, ví dụ `ni-de`. */
  id: string;
  kind: 'particle' | 'verb' | 'adjective';
  labels: [string, string];
  /** Các lần nhầm từ đợt hay nhầm gần nhất tới nay, mới nhất trước; `side` là bên của đáp án đúng, theo thứ tự `labels`. */
  mistakes: { entry: AnswerHistoryEntry; side: Side }[];
  improved: boolean;
  /** false: kho câu không bao giờ có đủ hai bên, khỏi nạp kho để biết. */
  canPractice: boolean;
}

export interface PairNote {
  lesson: number;
  grammarId: string;
  text: string;
  compare?: { right: string; wrong: string };
}

type Attempt = Pick<AnswerHistoryEntry, 'questionId' | 'targetId' | 'prompt' | 'answer' | 'userAnswer' | 'isCorrect'>;
type Evidence = { pairId: string; side: Side; wrong: boolean };

const plain = (text: string): string => stripFurigana(text).replace(/\s/g, '');

/** Cùng câu, cùng đáp án là một câu, dù lần này chọn ô còn lần khác gõ. */
export const sentenceKey = (q: { prompt: string; answer: string | string[] }): string => `${plain(q.prompt)}|${answerText(q.answer)}`;

function particlePair(answer: string, other: string): { pairId: string; side: Side } {
  const first = PARTICLES.indexOf(answer) < PARTICLES.indexOf(other);
  const [a, b] = first ? [answer, other] : [other, answer];
  return { pairId: `${PARTICLE_ROMAJI[a]}-${PARTICLE_ROMAJI[b]}`, side: first ? 0 : 1 };
}

function describePair(pairId: string): Pick<MixUp, 'kind' | 'labels' | 'canPractice'> | null {
  if (pairId === VERB_PAIR) return { kind: 'verb', labels: ['Nhóm 1', 'Nhóm 2'], canPractice: true };
  if (pairId === ADJECTIVE_PAIR) return { kind: 'adjective', labels: ['い', 'な'], canPractice: true };
  const [a, b, ...rest] = pairId.split('-').map((romaji) => PARTICLE_BY_TARGET.get(`particle-${romaji}`));
  if (!a || !b || rest.length > 0) return null;
  const canPractice = !ONE_SIDED_PAIRS.includes(pairId) && CONFUSION_PARTICLES[a]!.includes(b) && CONFUSION_PARTICLES[b]!.includes(a);
  return { kind: 'particle', labels: [a, b], canPractice };
}

/** Các trợ từ chắc chắn sai ở chỗ trống mà lượt này hỏi; rỗng khi không chắc lượt này hỏi chỗ nào. */
function wrongParticles(attempt: Attempt, answer: string): string[] {
  if (attempt.questionId.startsWith('cloze-')) {
    // Đọc câu đã lưu chứ không tra theo mã, vì mã cũ có thể đã trỏ sang câu khác.
    const [before, after, ...rest] = attempt.prompt.split(BLANK);
    if (after === undefined || rest.length > 0 || attempt.answer !== answer) return [];
    return particleChoices(answer, before!, after).wrong;
  }
  const drill = FILL_DRILLS.get(attempt.questionId);
  if (!drill || plain(drill.lines.map((l) => l.jp.replace(/\{\d+\}/g, BLANK)).join('')) !== plain(attempt.prompt)) return [];
  // Hai ô cùng một trợ từ chỉ lưu chung một kết quả, không biết ô nào sai.
  const [blank, ...others] = drill.blanks.filter((b) => b.answer === answer);
  if (!blank || others.length > 0) return [];
  return blank.choices.filter((c) => PARTICLES.includes(c) && c !== answer && !blank.accept?.includes(c));
}

/**
 * Một lượt trả lời nói gì về các cặp: lượt sai chỉ tính cho đúng cặp đã nhầm, lượt đúng tính cho mọi cặp mà bên kia
 * là lựa chọn sai. Xét lại bằng luật hôm nay; kết quả đã lưu mà mâu thuẫn với luật đó thì bỏ, để không tính oan.
 */
function evidenceOf(attempt: Attempt): Evidence[] {
  if (attempt.questionId.startsWith('conj-')) {
    const given = attempt.userAnswer ?? (attempt.isCorrect ? attempt.answer : '');
    const check = checkConjugationGroup(attempt.questionId, attempt.answer, given);
    if (!check || check.mixedUp === attempt.isCorrect) return [];
    return [{ pairId: check.kind === 'verb' ? VERB_PAIR : ADJECTIVE_PAIR, side: check.side, wrong: check.mixedUp }];
  }
  const answer = PARTICLE_BY_TARGET.get(attempt.targetId);
  if (!answer) return [];
  const given = attempt.userAnswer === undefined && attempt.isCorrect ? answer : normalizeJapaneseInput(attempt.userAnswer ?? '');
  if (attempt.isCorrect !== (given === answer)) return [];
  return wrongParticles(attempt, answer)
    .filter((p) => attempt.isCorrect || p === given)
    .map((p) => ({ ...particlePair(answer, p), wrong: !attempt.isCorrect }));
}

/**
 * Các cặp hay nhầm, nhầm nhiều nhất trước. Dòng lịch sử thiếu trường hoặc hỏng bị bỏ qua.
 * Đã là cặp hay nhầm thì chỉ rời "Cần luyện" bằng cách khá lên: nếu để lượt đúng đẩy lỗi ra ngoài, hai phiên luyện
 * đúng hết sẽ làm cặp biến mất thay vì được ghi nhận.
 */
export function summarizeMixUps(history: AnswerHistoryEntry[]): MixUp[] {
  const attempts = new Map<string, (Evidence & { entry: AnswerHistoryEntry })[]>();
  const entries = history
    .flatMap((raw) => validateAnswerHistoryEntry(raw) ?? [])
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.sessionId.localeCompare(b.sessionId) || a.position - b.position);
  for (const entry of entries) {
    for (const evidence of evidenceOf(entry)) {
      const list = attempts.get(evidence.pairId) ?? [];
      list.push({ ...evidence, entry });
      attempts.set(evidence.pairId, list);
    }
  }

  return [...attempts].flatMap(([id, all]): MixUp[] => {
    const pair = describePair(id);
    const windowStart = (end: number) => Math.max(0, end + 1 - RECENT_ATTEMPTS);
    const reached = all.findLastIndex((attempt, i) => {
      if (!attempt.wrong) return false;
      const wrong = all.slice(windowStart(i), i + 1).filter((a) => a.wrong);
      return wrong.length >= MIN_MISTAKES && new Set(wrong.map((a) => sentenceKey(a.entry))).size >= MIN_SENTENCES;
    });
    if (!pair || reached < 0) return [];
    const mistakes = all.slice(windowStart(reached)).filter((a) => a.wrong);
    const after = all.slice(all.lastIndexOf(mistakes.at(-1)!) + 1).filter((a) => !a.entry.usedHint);
    // Bên nào từng sai thì chính bên đó phải đúng lại; đúng mãi bên kia không chứng minh gì.
    const improved = [...new Set(mistakes.map((a) => a.side))].every(
      (side) => new Set(after.filter((a) => a.side === side).map((a) => a.entry.day)).size >= 2,
    );
    return [{ id, ...pair, mistakes: [...mistakes].reverse().map(({ entry, side }) => ({ entry, side })), improved }];
  }).sort((a, b) => b.mistakes.length - a.mistakes.length
    || b.mistakes[0]!.entry.occurredAt.localeCompare(a.mistakes[0]!.entry.occurredAt));
}

/** Tối đa 5 câu mỗi bên, câu lâu chưa gặp trước, trộn thứ tự. Rỗng khi một bên không đủ câu. */
export function selectMixUpQuestions(
  pool: QuestionItem[],
  pairId: string,
  history: AnswerHistoryEntry[],
  maxLesson: number,
): QuestionItem[] {
  const pair = describePair(pairId);
  if (!pair?.canPractice) return [];
  const { eligibleQuestions } = filterExercises(pool, {
    mode: 'lesson', lessons: Array.from({ length: maxLesson }, (_, i) => i + 1), maxLearnedLesson: maxLesson,
    selectedTypes: ['cloze', 'mc'], questionCount: 2 * QUESTIONS_PER_SIDE,
  }, new Set());

  const lastSeen = new Map<string, string>();
  for (const raw of history) {
    const entry = validateAnswerHistoryEntry(raw);
    if (!entry) continue;
    const key = sentenceKey(entry);
    if (entry.occurredAt > (lastSeen.get(key) ?? '')) lastSeen.set(key, entry.occurredAt);
  }

  // Khóa theo câu để một phiên không hỏi cùng một câu hai lần, lần chọn ô lần gõ.
  const sides = [new Map<string, QuestionItem>(), new Map<string, QuestionItem>()];
  for (const question of shuffle(eligibleQuestions)) {
    if (question.particleBank && !pair.labels.every((p) => question.particleBank!.includes(p))) continue;
    const evidence = evidenceOf({
      questionId: question.id, targetId: question.targetId, prompt: question.prompt,
      answer: answerText(question.answer), isCorrect: true,
    }).find((e) => e.pairId === pairId);
    if (evidence) sides[evidence.side]!.set(sentenceKey(question), question);
  }
  if (sides.some((side) => side.size < MIN_QUESTIONS_PER_SIDE)) return [];
  return shuffle(sides.flatMap((side) =>
    [...side]
      .sort(([a], [b]) => (lastSeen.get(a) ?? '').localeCompare(lastSeen.get(b) ?? ''))
      .slice(0, QUESTIONS_PER_SIDE)
      .map(([, question]) => question)));
}

/** Hai câu giống hệt nhau, chỉ đổi đúng một chỗ từ `from` sang `to`. */
function differsOnlyBy(right: string, wrong: string, from: string, to: string): boolean {
  for (let i = right.indexOf(from); i >= 0; i = right.indexOf(from, i + 1)) {
    if (right.slice(0, i) + to + right.slice(i + from.length) === wrong) return true;
  }
  return false;
}

/** Lời giải thích có sẵn trong các bài đã học, lấy bài sớm nhất; null khi chưa có mục nào nói đúng về cặp này. */
export function findPairNote(lessons: Lesson[], pairId: string): PairNote | null {
  const pair = describePair(pairId);
  if (!pair) return null;
  const [a, b] = pair.labels;
  for (const lesson of lessons) {
    for (const point of lesson.grammar) {
      const usage = point.guide?.usage ?? [];
      const source = { lesson: lesson.number, grammarId: point.id };
      if (pair.kind === 'verb') {
        // Hai ý đầu là dấu hiệu của nhóm 2 và của nhóm 1, phải đọc cùng nhau.
        if (point.id === 'grupos-verbos' && usage.length > 0) return { ...source, text: usage.slice(0, 2).map((u) => u.text).join(' ') };
        continue;
      }
      const match = usage.find(({ compare }) => {
        if (!compare) return false;
        const [right, wrong] = [plain(compare.right), plain(compare.wrong)];
        return pair.kind === 'adjective'
          ? point.id === 'predicado-adjetivo' && right.includes('くない') && wrong.includes('いじゃ')
          : differsOnlyBy(right, wrong, a, b) || differsOnlyBy(right, wrong, b, a);
      });
      if (match) return { ...source, text: match.text, compare: match.compare };
    }
  }
  return null;
}

/** Mẫu câu của một lần nhầm, để mở bài khi cặp chưa có lời giải thích. Không chắc mẫu còn tồn tại thì chỉ trả số bài. */
export function mistakeSource(lessons: Lesson[], entry: AnswerHistoryEntry): { lesson: number; grammarId?: string } {
  const id = /^cloze-\d+-(.+)-\d+-\d+$/.exec(entry.questionId)?.[1] ?? FILL_DRILLS.get(entry.questionId)?.grammarIds[0];
  const known = lessons.find((l) => l.number === entry.lesson)?.grammar.some((g) => g.id === id);
  return { lesson: entry.lesson, ...(known ? { grammarId: id } : {}) };
}

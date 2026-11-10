import type { AnswerResult, MatchingMistake, MatchingPair } from '../types/index.ts';
import { containsJapanese } from './japanese.ts';

/** Một lần ghép của người học: vế trái đã chạm và nghĩa/câu đáp đã ghép với nó. */
export interface MatchingAttempt {
  jp: string;
  vi: string;
}

const SEPARATOR = ' ↔ ';
const JOINER = ' · ';
/** Thay tạm " · " bên trong một vế đã biết để không bị cắt thành hai lần ghép. */
const GLUE = '\u0000';

/**
 * Đọc lại chuỗi `userAnswer` của dạng ghép cặp (`jp ↔ vi · jp ↔ vi`), cả dữ liệu đã lưu từ trước.
 * Vế phải có thể chứa " · " ("ngày mùng 7 · 7 ngày"), nên đoạn không có dấu ↔ nối tiếp vào vế phải trước nó.
 * `known` là các vế đã biết của câu: vế nào chứa " · " được giữ nguyên, kể cả khi đứng bên trái (chuỗi bị đảo vế).
 */
export function parseMatchingAttempts(text: string | undefined, known: readonly string[] = []): MatchingAttempt[] {
  const attempts: MatchingAttempt[] = [];
  let source = text ?? '';
  for (const k of known) if (k.includes(JOINER)) source = source.replaceAll(k, k.replaceAll(JOINER, GLUE));
  for (const part of source.split(JOINER)) {
    const at = part.indexOf(SEPARATOR);
    if (at >= 0) attempts.push({ jp: part.slice(0, at), vi: part.slice(at + SEPARATOR.length) });
    else if (attempts.length > 0 && part) attempts[attempts.length - 1]!.vi += `${JOINER}${part}`;
  }
  return attempts.map((a) => ({ jp: a.jp.replaceAll(GLUE, JOINER), vi: a.vi.replaceAll(GLUE, JOINER) }));
}

/** Tách `jp ↔ vi` của một cặp đúng (Điểm yếu lưu đáp án theo khuôn này); null nếu không phải cặp. */
export function parsePairAnswer(text: string | undefined): MatchingPair | null {
  const [attempt] = parseMatchingAttempts(text);
  return attempt ? { targetId: '', jp: attempt.jp, vi: attempt.vi } : null;
}

export interface PairReview {
  pair: MatchingPair;
  /** Các nghĩa người học đã ghép nhầm với vế này, không trùng nhau, theo thứ tự ghép. */
  wrongVi: string[];
  correct: boolean;
}

/**
 * Chia các cặp của câu thành cặp sai và cặp đúng theo các lần ghép nhầm.
 * Lần ghép nhầm có vế trái không thuộc cặp nào (dữ liệu cũ hoặc sửa tay) vẫn được giữ như một cặp sai,
 * với `pair.vi` rỗng vì không biết đáp án đúng.
 */
export function reviewMatchingPairs(
  pairs: readonly MatchingPair[],
  userAnswer: string | undefined,
  mistakes?: readonly MatchingMistake[],
): { rows: PairReview[]; wrong: PairReview[] } {
  // Có danh sách cặp sai có cấu trúc (lượt vừa làm): đó là nguồn đúng, khớp với điều đã chấm và ghi vào lịch ôn.
  if (mistakes?.length) return reviewFromMistakes(pairs, mistakes);
  // Không có (lịch sử đã lưu từ trước): suy từ chuỗi `jp ↔ vi`, theo vế trái của lần ghép nhầm.
  // Bản cũ ghi theo thứ tự chạm nên có chuỗi `vi ↔ jp`: vế trái là nghĩa và vế phải là từ của câu thì đảo lại.
  // Điểm yếu chỉ truyền một cặp nên vế phải (từ của cặp khác) không nằm trong tập jp; khi đó nhận vế phải có chữ Nhật,
  // còn vế phải lạ không có chữ Nhật thì giữ nguyên như dữ liệu không suy được (stray), không đoán.
  const viSet = new Set(pairs.map((p) => p.vi));
  const jpSet = new Set(pairs.map((p) => p.jp));
  const looksFlipped = (a: MatchingAttempt) =>
    viSet.has(a.jp) && !jpSet.has(a.jp) && (jpSet.has(a.vi) || (pairs.length === 1 && containsJapanese(a.vi)));
  const attempts = parseMatchingAttempts(userAnswer, [...viSet, ...jpSet]).map((a) => (looksFlipped(a) ? { jp: a.vi, vi: a.jp } : a));
  const rows = pairs.map((pair): PairReview => {
    const wrongVi = [...new Set(attempts.filter((a) => a.jp === pair.jp && a.vi !== pair.vi).map((a) => a.vi))];
    return { pair, wrongVi, correct: wrongVi.length === 0 };
  });
  const known = new Set(pairs.map((p) => p.jp));
  const stray = attempts
    .filter((a) => !known.has(a.jp))
    .map((a): PairReview => ({ pair: { targetId: '', jp: a.jp, vi: '' }, wrongVi: [a.vi], correct: false }));
  return { rows: [...rows, ...stray], wrong: [...rows.filter((r) => !r.correct), ...stray] };
}

function reviewFromMistakes(pairs: readonly MatchingPair[], mistakes: readonly MatchingMistake[]): { rows: PairReview[]; wrong: PairReview[] } {
  const byPair = new Map<number, Set<string>>();
  for (const { pairIndex, wrongWith } of mistakes) {
    const texts = byPair.get(pairIndex) ?? new Set<string>();
    // Luôn là nghĩa/câu đáp (cột phải) đã bị gán nhầm cho từ của `pairIndex`, bất kể người học chạm cột nào trước.
    for (const index of wrongWith) if (pairs[index]) texts.add(pairs[index]!.vi);
    byPair.set(pairIndex, texts);
  }
  const rows = pairs.map((pair, i): PairReview => ({ pair, wrongVi: [...(byPair.get(i) ?? [])], correct: !byPair.has(i) }));
  return { rows, wrong: rows.filter((r) => !r.correct) };
}

/**
 * Kết quả đại diện cho phản hồi của một câu. Câu ghép cặp trả nhiều kết quả, mỗi cặp sai mang các lần ghép nhầm của riêng nó;
 * phản hồi cần thấy tất cả cặp sai nên gộp `userAnswer` của mọi kết quả sai (cùng khuôn nên đọc lại được).
 */
export function representativeResult(results: AnswerResult[]): AnswerResult | undefined {
  const wrong = results.filter((r) => !r.isCorrect);
  const first = wrong[0] ?? results[0];
  if (!first || wrong.length < 2) return first;
  return {
    ...first,
    userAnswer: wrong.map((r) => r.userAnswer).filter(Boolean).join(' · '),
    mistakes: wrong.flatMap((r) => r.mistakes ?? []),
  };
}

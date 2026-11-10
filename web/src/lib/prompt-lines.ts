export const BLANK = '＿＿＿';

/**
 * Tách một dòng đề tại chỗ trống: [trước, sau] (đã bỏ khoảng trắng hai đầu, rỗng là không có chữ);
 * dòng không có chỗ trống trả [cả dòng, null].
 */
export function splitBlank(jp: string): [string, string | null] {
  const at = jp.indexOf(BLANK);
  if (at < 0) return [jp, null];
  return [jp.slice(0, at).trim(), jp.slice(at + BLANK.length).trim()];
}

/** Chữ điền vào chỗ trống sau khi trả lời: đáp án đầu tiên (đáp án tương đương xếp sau), bỏ furigana nếu có. */
export function filledAnswer(answer: string | string[]): string {
  const first = Array.isArray(answer) ? answer[0] ?? '' : answer;
  return first.replace(/\[[^\]]*\]/g, '');
}

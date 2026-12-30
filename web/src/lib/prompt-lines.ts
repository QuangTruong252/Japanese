export const BLANK = '＿＿＿';

export type PromptSegment =
  | { kind: 'text'; text: string }
  | { kind: 'blank'; index: number };

const BLANK_TOKEN_RE = /\{(\d+)\}|＿＿＿/g;

export function splitBlanks(jp: string): PromptSegment[] {
  const segments: PromptSegment[] = [];
  let cursor = 0;
  let seqIndex = 0;

  for (const m of jp.matchAll(BLANK_TOKEN_RE)) {
    const start = m.index!;
    if (start > cursor) {
      const text = jp.slice(cursor, start).trim();
      if (text) segments.push({ kind: 'text', text });
    }
    const index = m[1] !== undefined ? Number(m[1]) : seqIndex++;
    segments.push({ kind: 'blank', index });
    cursor = start + m[0].length;
  }

  if (cursor < jp.length) {
    const text = jp.slice(cursor).trim();
    if (text) segments.push({ kind: 'text', text });
  }

  return segments;
}

export function splitBlank(jp: string): [string, string | null] {
  const at = jp.indexOf(BLANK);
  if (at < 0) return [jp, null];
  return [jp.slice(0, at).trim(), jp.slice(at + BLANK.length).trim()];
}

export function filledAnswer(answer: string | string[]): string {
  const first = Array.isArray(answer) ? answer[0] ?? '' : answer;
  return first.replace(/\[[^\]]*\]/g, '');
}

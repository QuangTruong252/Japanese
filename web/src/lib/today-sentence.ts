export interface TodaySentenceItem {
  jp: string;
  vi: string;
  kana?: string;
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function hashString(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 33) ^ str.charCodeAt(i);
  }
  return Math.abs(hash >>> 0);
}

export function pickTodaySentence(
  examples?: TodaySentenceItem[] | null,
  dateOrKey?: Date | string,
  lessonNum?: number
): TodaySentenceItem | null {
  if (!examples || examples.length === 0) {
    return null;
  }
  if (examples.length === 1) {
    return examples[0];
  }

  const dateKey = typeof dateOrKey === 'string'
    ? dateOrKey
    : getLocalDateKey(dateOrKey instanceof Date ? dateOrKey : new Date());

  const key = lessonNum !== undefined ? `${dateKey}:lesson-${lessonNum}` : dateKey;
  const hash = hashString(key);
  const index = hash % examples.length;
  return examples[index] ?? examples[0];
}

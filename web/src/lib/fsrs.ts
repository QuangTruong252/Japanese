import {
  fsrs,
  generatorParameters,
  Rating,
  createEmptyCard,
  type Card,
  type Grade,
} from 'ts-fsrs';

const scheduler = fsrs(generatorParameters({ enable_fuzz: true }));

export const ELAPSED_SAMPLE_SIZE = 5;

export function medianElapsedMs(samples: number[]): number | null {
  if (samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

export function pushElapsedSample(samples: number[], elapsedMs: number): number[] {
  return [...samples, elapsedMs].slice(-ELAPSED_SAMPLE_SIZE);
}

export function rateAnswer(
  isCorrect: boolean,
  elapsedMs: number,
  medianMs: number | null,
  usedHint: boolean = false
): Grade {
  if (!isCorrect) return Rating.Again;
  if (medianMs === null) return Rating.Good;
  if (elapsedMs > medianMs * 2) return Rating.Hard;
  if (elapsedMs < medianMs / 2 && !usedHint) return Rating.Easy;
  return Rating.Good;
}

export function applyReview(
  card: Card | null | undefined,
  rating: Grade,
  now: Date = new Date()
) {
  const currentCard: Card = card ? card : createEmptyCard(now);
  const recordLogItem = scheduler.next(currentCard, now, rating);
  return {
    card: recordLogItem.card,
    dueAt: recordLogItem.card.due,
  };
}

export function newCard(now: Date = new Date()): Card {
  return createEmptyCard(now);
}

export { Rating };
export type { Card, Grade };

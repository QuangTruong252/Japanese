type ReviewedCard = { fsrsCard: { reps: number } };

export function isNewWord(item: ReviewedCard | undefined): boolean {
  return !item?.fsrsCard.reps;
}

export function orderForPicking<T extends { reviewItem?: ReviewedCard }>(entries: readonly T[]): T[] {
  return [...entries.filter((e) => isNewWord(e.reviewItem)), ...entries.filter((e) => !isNewWord(e.reviewItem))];
}

export const NEVER_ASKABLE_TARGETS: ReadonlySet<string> = new Set(['grammar-14-01']);

export const isCountableDue = (targetId: string): boolean => !NEVER_ASKABLE_TARGETS.has(targetId);

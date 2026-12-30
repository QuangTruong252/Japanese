export const NEVER_ASKABLE_TARGETS: ReadonlySet<string> = new Set();

export const isCountableDue = (targetId: string): boolean => !NEVER_ASKABLE_TARGETS.has(targetId);

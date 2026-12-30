import type { TargetType } from '../types/index.ts';

export function weakFilterTypes(
  present: ReadonlySet<TargetType>,
  order: readonly TargetType[],
): TargetType[] {
  const types = order.filter((type) => present.has(type));
  return types.length > 1 ? types : [];
}

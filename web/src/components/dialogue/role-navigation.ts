export function verticalRoleIndex(index: number, count: number, key: 'ArrowUp' | 'ArrowDown'): number {
  const next = index + (key === 'ArrowDown' ? 2 : -2);
  return next >= 0 && next < count ? next : index;
}

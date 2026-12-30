export function createOnce<T>(): (run: () => Promise<T>) => Promise<T> {
  let current: Promise<T> | null = null;
  return (run) => {
    if (current) return current;
    const started: Promise<T> = run();
    current = started;
    started.catch(() => {
      if (current === started) current = null;
    });
    return started;
  };
}

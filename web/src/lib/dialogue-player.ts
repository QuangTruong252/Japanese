type Utterance = Pick<EventTarget, 'addEventListener'>;

let current: (() => void) | null = null;

export function playLines(
  count: number,
  speakAt: (index: number) => Utterance | null,
  onActive: (index: number | null) => void,
): () => void {
  current?.();
  let stopped = false;
  const finish = () => {
    if (stopped) return;
    stopped = true;
    if (current === finish) current = null;
    onActive(null);
  };
  current = finish;
  const play = (index: number) => {
    if (stopped) return;
    if (index >= count) return finish();
    const utterance = speakAt(index);
    if (!utterance) return finish();
    onActive(index);
    utterance.addEventListener('end', () => play(index + 1));
    utterance.addEventListener('error', finish);
  };
  play(0);
  return finish;
}

export const GLOSSARY_MIN_WIDTH = 280;

interface SizedEntry {
  labelJp: string;
  meaningsVi: string[];
  exampleJp?: string;
  illustration?: unknown;
}

export function glossaryWidth(entries: readonly SizedEntry[], max: number): number {
  const wanted = entries.reduce((widest, e) => {
    if (e.exampleJp || e.illustration) return max;
    const title = e.labelJp.length * 30 + 190;
    const meaning = Math.max(0, ...e.meaningsVi.map((m) => m.length)) * 8 + 32;
    return Math.max(widest, title, meaning);
  }, 0);
  return Math.min(Math.max(wanted, GLOSSARY_MIN_WIDTH), max);
}

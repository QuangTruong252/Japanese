import source from '../data/hanviet-guess.json' with { type: 'json' };
import type { VocabWord } from '../types/index.ts';
import { loadVocab } from './lessons.ts';

export interface HanvietClue {
  /** Phần chữ Hán của từ cần đoán. */
  part: string;
  /** Âm Hán Việt của phần đó. */
  hanviet: string;
  /** Từ ở bài trước chứa phần đó, kèm nghĩa. */
  word: string;
  meaning: string;
}

export interface HanvietGuess {
  clues?: HanvietClue[];
  /** Nghĩa dễ hiểu nhầm theo âm Hán Việt. */
  trap?: string;
}

const clueRefs: Record<string, Record<string, string>> = source.clues;
const traps: Record<string, string> = source.traps;

async function findWord(ref: string): Promise<VocabWord> {
  const [lesson, id] = ref.split(':');
  const word = (await loadVocab(Number(lesson))).find((w) => w.id === id);
  if (!word) throw new Error(`Gợi ý Hán Việt trỏ tới từ không tồn tại: ${ref}`);
  return word;
}

/** Bỏ ngữ cảnh cuối như `入る[喫茶店に〜]` hay `vào [quán cà phê]`: hàng gợi ý chỉ cần chính từ đó. */
const withoutContext = ({ word, meaning }: VocabWord) => ({
  word: word.replace(/(?<=[ぁ-ん])\[.*〜\]$/, ''),
  meaning: meaning.vi.replace(/ \[[^\]]*\]$/, ''),
});

function resolveClues(target: VocabWord, parts: Record<string, string>): Promise<HanvietClue[]> {
  const syllables = target.hanviet?.split(/\s+/) ?? [];
  let used = 0;
  return Promise.all(
    Object.entries(parts).map(async ([part, ref]) => {
      // Mỗi chữ Hán một âm. Lấy âm trước await để vị trí tăng theo đúng thứ tự các phần.
      const hanviet = syllables.slice(used, (used += [...part].length)).join(' ');
      return { part, hanviet, ...withoutContext(await findWord(ref)) };
    }),
  );
}

/**
 * Gợi ý đoán nghĩa và cảnh báo hiểu nhầm của một bài, theo id từ. Chỉ gọi ở server: client chỉ `import type`
 * từ file này, nếu không dữ liệu của cả 50 bài sẽ vào bundle trình duyệt.
 */
export async function loadHanvietGuesses(lesson: number): Promise<Record<string, HanvietGuess>> {
  const guesses: Record<string, HanvietGuess> = {};
  for (const word of await loadVocab(lesson)) {
    const key = `${lesson}:${word.id}`;
    const parts = clueRefs[key];
    const trap = traps[key];
    if (parts || trap) guesses[word.id] = { clues: parts && (await resolveClues(word, parts)), trap };
  }
  return guesses;
}

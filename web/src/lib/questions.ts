import type { Lesson, VocabWord, QuestionItem, MatchingPair } from '../types/index.ts';
import { containsKanji, stripFurigana, toKanaSentence } from './japanese.ts';
import { pickDistractors, type DistractorCandidate } from './distractors.ts';
import type { Drill } from '../types/drills.ts';
import { drillQuestions } from './drills.ts';
import { cleanDisplayWord, conjugationQuestions } from './conjugation.ts';
import { BLANK } from './prompt-lines.ts';
import { particleWhy } from './particle-roles.ts';
import { splitReorderBlocks } from './reorder-blocks.ts';
import { resolveListening } from './listening-readings.ts';

export const CONFUSION_PARTICLES: Record<string, string[]> = {
  は: ['も', 'に', 'で', 'と', 'へ', 'から'],
  が: ['を', 'に', 'も', 'で', 'と', 'へ'],
  を: ['が', 'に', 'で', 'へ', 'と', 'まで', 'の', 'から'],
  に: ['で', 'を', 'が', 'と', 'まで', 'も', 'の'],
  で: ['に', 'を', 'へ', 'と', 'が', 'まで'],
  へ: ['を', 'で', 'から', 'と', 'が'],
  と: ['や', 'に', 'も', 'で', 'の'],
  も: ['は', 'と', 'が', 'を', 'に'],
  から: ['まで', 'に', 'で', 'へ', 'と'],
  まで: ['から', 'に', 'へ', 'で', 'を', 'と', 'が'],
  の: ['は', 'が', 'に', 'で', 'と'],
  や: ['と', 'も', 'の', 'に', 'で', 'が'],
};

const ALSO_CORRECT: [string, string[], RegExp, RegExp?][] = [
  ['は', ['に'], /^(?![^。、がは]*です)/, /(曜日|の日|今晩|今夜|夏)$/],
  ['は', ['で'], /^/, /外$/],
  ['が', ['を'], /^(食べられる|弾ける|書きにくい)/],
  ['を', ['が'], /^([^。、]*たい|過ぎ)/],
  ['を', ['で'], /^(散歩|右へ|左へ|曲)/],
  ['を', ['で'], /^話/, /語$/],
  ['を', ['から'], /^(降り|出[てまるた])/],
  ['を', ['に', 'へ'], /^(旅行|ご?案内)/],
  ['を', ['に'], /^[^。、]*(寝させ|休ませ|出張させ)/],
  ['に', ['へ'], /^(着|入れ|招待)/],
  ['に', ['へ', 'まで'], /^戻/, /[^時]$/],
  ['に', ['と'], /^(会[いうえっ]|相談|な[らりるっ])/, /[^覧]$/],
  ['に', ['を'], /^登/],
  ['に', ['で'], /^(終わ|倒れ|大きい木が倒れ|メモ|車を止め)/],
  ['に', ['から'], /^([^。、に]*を(もら|いただ|借り)|習|[^。、に]*を(習|頼まれ))/],
  ['で', ['を'], /^(話|泳)/],
  ['で', ['を'], /^書/, /字$/],
  ['で', ['が'], /^/, /自分$/],
  ['で', ['に'], /^見/, /夢$/],
  ['へ', ['に'], /^/],
  ['まで', ['に', 'へ'], /^(どうやって)?行/],
  ['や', ['と'], /^[^。、]*など/],
];

const AFTER_QUESTION_WORD = /(誰|だれ|何|なに|いつ|どこ|どれ|どちら|(どんな|どの)[^。、はがをにでへとも]*)$/;

export const PARTICLE_ROMAJI: Record<string, string> = {
  は: 'wa',
  が: 'ga',
  を: 'wo',
  に: 'ni',
  で: 'de',
  へ: 'e',
  と: 'to',
  も: 'mo',
  から: 'kara',
  まで: 'made',
  の: 'no',
  や: 'ya',
};

const PRE_PARTICLE_HIRAGANA =
  'これ|それ|あれ|どれ|ここ|そこ|あそこ|どこ|こちら|そちら|あちら|どちら|だれ|なに|いつ|さん|ちゃん|くん|わたし|あなた|かれ|かのじょ|みんな|きのう|きょう|あした|いま|まえ|うしろ|なか|そと|うえ|した|となり|ちかく|みぎ|ひだり';

export const PARTICLE_PATTERN = new RegExp(
  `(?<=\\]|[\\u30a1-\\u30f3\\u30fc]|${PRE_PARTICLE_HIRAGANA})(${Object.keys(CONFUSION_PARTICLES).join('|')})(?=[ \\u30000-9\\uff10-\\uff19\\u4e00-\\u9fa5\\u3005\\u30a1-\\u30f3「])`,
  'g'
);

const INSIDE_WORD = /いつも$|それに$/;

export const particleBlanks = (jp: string): { match: RegExpExecArray; matchIdx: number }[] =>
  [...jp.matchAll(PARTICLE_PATTERN)]
    .map((match, matchIdx) => ({ match, matchIdx }))
    .filter(({ match }) => !INSIDE_WORD.test(jp.slice(0, match.index + match[1]!.length)));

const PARTICLE_BANK_ORDER = ['は', 'が', 'を', 'に', 'で', 'へ', 'と', 'も', 'から', 'まで', 'の', 'や'] as const;

export const particleChoices = (
  particle: string,
  before: string,
  after: string,
): { alsoCorrect: string[]; wrong: string[]; bank: string[] } => {
  const plain = (text: string) => stripFurigana(text).replace(/[ 　]/g, '');
  const [left, right] = [plain(before), plain(after)];
  const alsoCorrect = ALSO_CORRECT.filter(
    ([answer, , next, previous]) => answer === particle && next.test(right) && (!previous || previous.test(left)),
  ).flatMap(([, others]) => others);
  const wrong = CONFUSION_PARTICLES[particle]!.filter((p) => !alsoCorrect.includes(p));
  if (particle === 'が' && AFTER_QUESTION_WORD.test(left)) wrong.unshift('は');
  const bank = [particle, ...wrong.slice(0, 5)];
  return { alsoCorrect, wrong, bank: PARTICLE_BANK_ORDER.filter((p) => bank.includes(p)) };
};

const notesFor = (options: readonly string[], notes: ReadonlyMap<string, string>): Record<string, string> =>
  Object.fromEntries(options.flatMap((option) => (notes.has(option) ? [[option, notes.get(option)!]] : [])));

const wordTypeGroup = (type: VocabWord['type']): string =>
  type.startsWith('verb-') ? 'verb' : type;

const wordKey = (word: string): string => stripFurigana(cleanDisplayWord(word)).replace(/[\s　]/g, '');

const QUALIFIER = /\([^)]*\)|\[[^\]]*\]/g;

const meaningGlosses = (meaning: string): string[] =>
  meaning
    .toLowerCase()
    .replace(QUALIFIER, '')
    .split(/[,;/]/)
    .map((gloss) => gloss.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

const familySide = (meaning: string): 'other' | 'own' | null =>
  /của người khác/.test(meaning) ? 'other' : /của (mình|tôi)/.test(meaning) ? 'own' : null;

export const meaningsOverlap = (a: string, b: string): boolean => {
  const [left, right] = [familySide(a), familySide(b)];
  if (left && right && left !== right) return false;
  const glosses = meaningGlosses(b);
  return meaningGlosses(a).some((gloss) => glosses.includes(gloss));
};

const pickRandom = <T>(items: readonly T[], count: number): T[] =>
  [...items].sort(() => Math.random() - 0.5).slice(0, count);

export const buildAuxiliaryIndex = (vocabByLesson: Map<number, VocabWord[]>): Map<string, number> => {
  const index = new Map<string, number>();
  for (const [lesson, words] of vocabByLesson.entries()) {
    for (const w of words) {
      const surface = stripFurigana(w.word);
      if (surface) {
        index.set(surface, lesson);
      }
    }
  }
  return index;
};

export const extractAuxiliaryLessons = (sentence: string, index: Map<string, number>): number[] => {
  const stripped = stripFurigana(sentence);
  const sortedKeys = Array.from(index.keys()).sort((a, b) => b.length - a.length);
  const lessons = new Set<number>();
  let remaining = stripped;

  for (const key of sortedKeys) {
    if (remaining.includes(key)) {
      lessons.add(index.get(key)!);
      remaining = remaining.split(key).join(' ');
    }
  }

  return Array.from(lessons).sort((a, b) => a - b);
};

const pad2 = (n: number | string): string => String(n).padStart(2, '0');

const questionsCache = new Map<string, QuestionItem[]>();

export const getQuestionsCacheKey = (
  lessons: Lesson[],
  vocabByLesson: Map<number, VocabWord[]>
): string => {
  const lessonNums = lessons.map((l) => l.number).sort((a, b) => a - b);
  const vocabNums = Array.from(vocabByLesson.keys()).sort((a, b) => a - b);
  return `lessons:${lessonNums.join(',')};vocab:${vocabNums.join(',')}`;
};

export const clearQuestionsCache = (): void => {
  questionsCache.clear();
};

export const generateQuestions = (
  lessons: Lesson[],
  vocabByLesson: Map<number, VocabWord[]>,
  drills: readonly Drill[],
): QuestionItem[] => {
  const cacheKey = getQuestionsCacheKey(lessons, vocabByLesson);
  const cached = questionsCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const questions: QuestionItem[] = [];
  const auxIndex = buildAuxiliaryIndex(vocabByLesson);

  const allVocabCandidates: (DistractorCandidate & { key: string })[] = [];
  const entriesByGloss = new Map<string, { key: string; meaning: string }[]>();
  const allWordEntries: { word: string; key: string; stripped: string; meaning: string; group: string }[] = [];
  const noteByKana = new Map<string, string>();
  const noteByMeaning = new Map<string, string>();
  const noteByWord = new Map<string, string>();

  for (const words of vocabByLesson.values()) {
    for (const w of words) {
      const stripped = stripFurigana(w.word);
      allVocabCandidates.push({
        kana: w.kana,
        type: w.type,
        stripped,
        key: wordKey(w.word),
      });
      for (const gloss of meaningGlosses(w.meaning.vi)) {
        entriesByGloss.set(gloss, [...(entriesByGloss.get(gloss) ?? []), { key: wordKey(w.word), meaning: w.meaning.vi }]);
      }
      if (w.meaning.vi) {
        const shown = cleanDisplayWord(w.word);
        noteByKana.set(w.kana, `${w.kana} là cách đọc của ${shown}, nghĩa là “${w.meaning.vi}”.`);
        noteByMeaning.set(w.meaning.vi, `“${w.meaning.vi}” là nghĩa của ${shown}.`);
        noteByWord.set(w.word, `${shown} nghĩa là “${w.meaning.vi}”.`);
        allWordEntries.push({
          word: w.word,
          key: wordKey(w.word),
          stripped,
          meaning: w.meaning.vi,
          group: wordTypeGroup(w.type),
        });
      }
    }
  }

  for (const [lessonNum, words] of vocabByLesson.entries()) {
    words.forEach((word, idx) => {
      const targetId = `vocab-${pad2(lessonNum)}-${pad2(idx + 1)}`;
      const strippedWord = stripFurigana(word.word);
      const key = wordKey(word.word);
      const alsoRight = new Set([
        key,
        ...meaningGlosses(word.meaning.vi)
          .flatMap((gloss) => entriesByGloss.get(gloss)!)
          .filter((entry) => meaningsOverlap(entry.meaning, word.meaning.vi))
          .map((entry) => entry.key),
      ]);
      const otherEntries = allWordEntries.filter((c) => c.meaning !== word.meaning.vi && !alsoRight.has(c.key));
      const example = word.example ? { example: { jp: word.example.jp, vi: word.example.translation.vi } } : {};

      if (containsKanji(stripFurigana(cleanDisplayWord(word.word)))) {
        const readingDistractors = pickDistractors(
          { kana: word.kana, type: word.type, stripped: strippedWord },
          allVocabCandidates.filter((c) => c.key !== key),
          3
        );
        questions.push({
          id: `mc-read-${targetId}`,
          type: 'mc',
          lesson: lessonNum,
          auxiliaryLessons: [lessonNum],
          targetId,
          prompt: strippedWord,
          context: 'Chọn cách đọc đúng của từ',
          options: [word.kana, ...readingDistractors].sort(),
          answer: word.kana,
          optionNotes: notesFor(readingDistractors, noteByKana),
          ...example,
          explanationJp: word.word,
          explanationVi: `${word.kana} · ${word.meaning.vi}`,
        });
      }

      const group = wordTypeGroup(word.type);

      const sameGroupMeanings = [
        ...new Set(
          otherEntries
            .filter((c) => c.group === group)
            .map((c) => c.meaning)
        ),
      ];
      const meaningDistractors = pickRandom(sameGroupMeanings, 3);
      if (meaningDistractors.length < 3) {
        const picked = new Set(meaningDistractors);
        const otherGroupMeanings = [
          ...new Set(
            otherEntries
              .filter((c) => c.group !== group && !picked.has(c.meaning))
              .map((c) => c.meaning)
          ),
        ];
        meaningDistractors.push(...pickRandom(otherGroupMeanings, 3 - meaningDistractors.length));
      }

      questions.push({
        id: `mc-mean-${targetId}`,
        type: 'mc',
        lesson: lessonNum,
        auxiliaryLessons: [lessonNum],
        targetId,
        prompt: word.word,
        context: 'Chọn nghĩa tiếng Việt chính xác',
        options: [word.meaning.vi, ...meaningDistractors].sort(),
        answer: word.meaning.vi,
        optionNotes: notesFor(meaningDistractors, noteByMeaning),
        ...example,
      });

      if (word.meaning.vi) {
        const sameGroupWords = new Map<string, string>();
        for (const c of otherEntries) {
          if (c.group === group && !sameGroupWords.has(c.stripped)) {
            sameGroupWords.set(c.stripped, c.word);
          }
        }
        const pickedSame = pickRandom([...sameGroupWords.entries()], 3);
        const viJpDistractors = pickedSame.map(([, w]) => w);
        if (viJpDistractors.length < 3) {
          const seenStripped = new Set<string>([strippedWord, ...pickedSame.map(([s]) => s)]);
          const otherGroupWords = new Map<string, string>();
          for (const c of otherEntries) {
            if (!seenStripped.has(c.stripped) && c.group !== group && !otherGroupWords.has(c.stripped)) {
              otherGroupWords.set(c.stripped, c.word);
            }
          }
          viJpDistractors.push(...pickRandom([...otherGroupWords.values()], 3 - viJpDistractors.length));
        }

        if (viJpDistractors.length >= 1) {
          questions.push({
            id: `mc-vi-jp-${targetId}`,
            type: 'mc',
            lesson: lessonNum,
            auxiliaryLessons: [lessonNum],
            targetId,
            prompt: word.meaning.vi,
            context: 'Chọn từ tiếng Nhật đúng',
            options: [word.word, ...viJpDistractors].sort(),
            answer: word.word,
            optionNotes: notesFor(viJpDistractors, noteByWord),
            ...example,
            explanationJp: word.word,
            explanationVi: `${word.kana} · ${word.meaning.vi}`,
          });
        }
      }
    });

    for (let i = 0; i < words.length; i += 5) {
      const chunk = words.slice(i, i + 5);
      if (chunk.length >= 4) {
        const pairs: MatchingPair[] = chunk.map((w, chunkIdx) => ({
          targetId: `vocab-${pad2(lessonNum)}-${pad2(i + chunkIdx + 1)}`,
          jp: w.word,
          vi: w.meaning.vi,
        }));
        questions.push({
          id: `matching-${pad2(lessonNum)}-${Math.floor(i / 5) + 1}`,
          type: 'matching',
          lesson: lessonNum,
          auxiliaryLessons: [lessonNum],
          targetId: pairs[0]!.targetId,
          prompt: 'Ghép từ tiếng Nhật với nghĩa tiếng Việt tương ứng',
          pairs,
          options: pairs.map((p) => p.vi).sort(),
          answer: pairs.map((p) => p.vi),
        });
      }
    }
  }

  for (const lesson of lessons) {
    const lessonNum = lesson.number;

    lesson.grammar.forEach((point, pointIdx) => {
      const grammarTargetId = `grammar-${pad2(lessonNum)}-${pad2(pointIdx + 1)}`;

      point.examples.forEach((example, exIdx) => {
        const auxLessons = extractAuxiliaryLessons(example.jp, auxIndex);
        if (!auxLessons.includes(lessonNum)) {
          auxLessons.push(lessonNum);
          auxLessons.sort((a, b) => a - b);
        }

        particleBlanks(example.jp).forEach(({ match, matchIdx }, blankIdx) => {
          const particle = match[1]!;
          const use = example.particles?.[blankIdx];
          const romaji = PARTICLE_ROMAJI[particle] ?? particle;
          const targetId = `particle-${romaji}`;
          const before = example.jp.slice(0, match.index);
          const after = example.jp.slice(match.index! + particle.length);
          const prompt = `${before}${BLANK}${after}`;
          const { alsoCorrect, bank } = particleChoices(particle, before, after);
          const distractors = pickRandom(bank.filter((p) => p !== particle), 3);

          questions.push({
            id: `cloze-${pad2(lessonNum)}-${point.id}-${exIdx}-${matchIdx}`,
            type: 'cloze',
            lesson: lessonNum,
            auxiliaryLessons: auxLessons,
            targetId,
            prompt,
            context: example.translation.vi,
            options: [particle, ...distractors].sort(),
            answer: particle,
            acceptedVariants: [particle, ...alsoCorrect],
            particleBank: bank,
            explanationVi: example.translation.vi,
            explanationJp: example.jp,
            ...(use ? { whyVi: particleWhy(use) } : {}),
          });
        });

        const blocks = splitReorderBlocks(example.jp);
        if (blocks) {
          questions.push({
            id: `reorder-${pad2(lessonNum)}-${point.id}-${exIdx}`,
            type: 'reorder',
            lesson: lessonNum,
            auxiliaryLessons: auxLessons,
            targetId: grammarTargetId,
            prompt: example.translation.vi,
            context: 'Sắp xếp các cụm từ thành câu hoàn chỉnh',
            options: [...blocks].sort(() => Math.random() - 0.5),
            answer: blocks,
            explanationVi: example.translation.vi,
            explanationJp: example.jp,
            whyVi: point.explanation.vi,
          });
        }

        const listening = resolveListening({
          id: `listening-${pad2(lessonNum)}-${point.id}-${exIdx}`,
          type: 'listening',
          lesson: lessonNum,
          auxiliaryLessons: auxLessons,
          targetId: grammarTargetId,
          prompt: example.jp,
          context: 'Nghe audio/phát âm và nhập lại câu chính xác',
          answer: toKanaSentence(example.jp),
          acceptedVariants: [toKanaSentence(example.jp), stripFurigana(example.jp)],
          explanationVi: example.translation.vi,
          explanationJp: example.jp,
          whyVi: point.explanation.vi,
        });
        if (listening) questions.push(listening);
      });
    });
  }

  questions.push(...drillQuestions(lessons, drills));

  questions.push(...conjugationQuestions(lessons, vocabByLesson));

  questionsCache.set(cacheKey, questions);
  return questions;
};

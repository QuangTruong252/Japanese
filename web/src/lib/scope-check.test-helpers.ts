import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import kuromoji from 'kuromoji';
import type { IpadicFeatures, Tokenizer } from 'kuromoji';
import { containsKanji, parseFurigana, stripFurigana, toKanaSentence } from './japanese.ts';
import { loadLesson, loadVocab } from './lessons.ts';
import { ALL } from './catalogs-all.ts';
import charactersData from '../data/n5/characters.json' with { type: 'json' };
import type { Lesson, VocabWord } from '../types/index.ts';
import type { ComprehensionItem, DataBase, Drill, FillDrill, Line, MatchDrill, OrderDrill, ReadingDrill } from '../types/drills.ts';
import { validateIllustrationAsset } from './illustrations.ts';
import { PARTICLE_ROMAJI } from './questions.ts';
import { isLessonNumber, LAST_LESSON } from './lesson-range.ts';

const dicPath = path.join(path.dirname(createRequire(import.meta.url).resolve('kuromoji/package.json')), 'dict');
export const tokenizer = await new Promise<Tokenizer<IpadicFeatures>>((resolve, reject) => {
  kuromoji.builder({ dicPath }).build((err, built) => (err ? reject(err) : resolve(built)));
});

export const ALLOWED: { token: string; from: number; reason: string }[] = [
  { token: 'マイ', from: 1, reason: 'Nhân vật cố định của mọi hội thoại; được nhắc tên cả trong tình huống không đóng vai.' },
  { token: '田中', from: 1, reason: 'Nhân vật cố định của mọi hội thoại; được nhắc tên cả trong tình huống không đóng vai.' },
  { token: '森', from: 1, reason: 'Nhân vật cố định của mọi hội thoại; được nhắc tên cả trong tình huống không đóng vai.' },
  { token: 'ベトナム', from: 1, reason: 'Quê của マイ, nhân vật chính; từ vựng chỉ có các nước trong sách.' },
  {
    token: 'の',
    from: 2,
    reason: 'の thay danh từ (私のです, マイさんのですか) là ngữ pháp bài 2; kuromoji gắn nhãn danh từ phi tự lập nên không rơi vào nhóm trợ từ được miễn.',
  },
  {
    token: '甲子園',
    from: 5,
    reason: 'Ga đích trong câu tựa của bài 5 (この電車は甲子園へ行きますか); từ vựng không liệt kê địa danh này.',
  },
  { token: 'ほう', from: 12, reason: 'mẫu ngữ pháp bài 12: Nのほうが; từ vựng không liệt kê thành phần này.' },
  { token: 'いけ', from: 15, reason: 'mẫu ngữ pháp bài 15: 〜てはいけません; từ vựng không liệt kê thành phần này.' },
  { token: 'しまう', from: 29, reason: 'mẫu ngữ pháp bài 29: 〜てしまいます; từ vựng bài 30 chỉ có しまう nghĩa là cất đi.' },
  { token: 'あ', from: 29, reason: 'Thán từ khi chợt nhận ra, như ああ và えっ đã có trong từ vựng.' },
  { token: 'そのまま', from: 30, reason: 'thành phần của cụm そのままに する học ở bài 30.' },
  { token: 'なり', from: 17, reason: 'mẫu ngữ pháp bài 17: 〜なければなりません; なる chỉ vào từ vựng ở bài 19 nhưng なりません là thành phần cố định của mẫu.' },
  { token: 'こと', from: 18, reason: 'mẫu ngữ pháp bài 18: Vる ことが できます, 趣味は Vる ことです; từ vựng không liệt kê thành phần này.' },
  { token: '大川', from: 24, reason: 'Người hàng xóm đã xuất hiện từ bài 2; Mai nhắc lại người giúp chuẩn bị tiệc khi kể với Tanaka.' },
  { token: 'ん', from: 26, reason: 'mẫu ngữ pháp bài 26: 〜んです; kuromoji gắn nhãn danh từ phi tự lập như の.' },
  { token: 'ない', from: 26, reason: 'phủ định thể thường của ある (học ở bài 20), kuromoji trả về từ gốc ない.' },
  { token: '気分', from: 26, reason: 'Học trong cụm 気分がいい, 気分が悪い; khi cụm chia sang quá khứ thì phần 悪い đổi dạng nên 気分 đứng riêng.' },
  { token: 'つもり', from: 31, reason: 'mẫu ngữ pháp bài 31: 〜つもりです; từ vựng không liệt kê thành phần này.' },
  { token: 'しれる', from: 32, reason: 'mẫu ngữ pháp bài 32: 〜かもしれません; kuromoji tách ra động từ しれる.' },
  { token: 'とおり', from: 34, reason: 'mẫu ngữ pháp bài 34: 〜とおりに; từ vựng không liệt kê thành phần này.' },
  { token: 'どおり', from: 34, reason: 'mẫu ngữ pháp bài 34: danh từ + どおりに; từ vựng không liệt kê thành phần này.' },
  { token: 'よう', from: 36, reason: 'mẫu ngữ pháp bài 36 và 47: 〜ように, 〜ようです; từ vựng không liệt kê thành phần này.' },
  { token: 'さ', from: 40, reason: 'mẫu ngữ pháp bài 40: 広さ, 大切さ; kuromoji tách さ khỏi tính từ な.' },
  { token: 'みたい', from: 40, reason: 'mẫu ngữ pháp bài 40: 〜て みたいです; kuromoji nhầm với みたい nghĩa là "giống như".' },
  { token: 'うまい', from: 40, reason: 'thành phần của cụm うまく いく học ở bài 40.' },
  { token: '使い方', from: 14, reason: 'Ghép từ 使う và 〜方 (bài 14); kuromoji gộp thành một danh từ.' },
  { token: 'ため', from: 42, reason: 'mẫu ngữ pháp bài 42: 〜ために; từ vựng không liệt kê thành phần này.' },
  { token: 'すぎ', from: 44, reason: 'mẫu ngữ pháp bài 44: 〜すぎます, 食べすぎ; từ vựng không liệt kê thành phần này.' },
  { token: 'にくい', from: 44, reason: 'mẫu ngữ pháp bài 44: 〜にくいです; kuromoji tách riêng khi chia quá khứ.' },
  { token: '場合', from: 45, reason: 'mẫu ngữ pháp bài 45: 〜場合は; từ vựng không liệt kê thành phần này.' },
  { token: '来さ', from: 48, reason: 'Dạng sai khiến 来させる; kuromoji nhầm phần đầu với động từ 来す.' },
  { token: 'お話', from: 49, reason: 'Kính ngữ お + 話; kuromoji gộp thành một danh từ.' },
  { token: '東京', from: 26, reason: 'Địa danh quen thuộc; từ vựng chỉ có 東京スカイツリー (bài 19).' },
  { token: '大阪', from: 25, reason: 'Địa danh đích cho tình huống Tanaka chuyển công tác; cần phân biệt nơi đến với nơi đang sống.' },
];

export const KANJI = /[一-鿿㐀-䶿々〆〇ヶ]/u;
export const IGNORED_IN_READING = /[「」『』\s　]/gu;

export function assertDialogueSpacing(jp: string, kana: string, at: string): void {
  const written = stripFurigana(jp);
  for (const [field, text] of [['jp', written], ['kana', kana]]) {
    for (const chunk of text.split(/[ 　]+/u)) {
      assert.doesNotMatch(chunk, /[。？！]./u, `${at}: ${field} cụm "${chunk}" thiếu dấu cách sau dấu kết câu`);
    }
  }
  for (const chunk of written.split(/[ 　]+/u)) {
    assert.ok([...chunk].length <= 10, `${at}: jp cụm "${chunk}" dài ${[...chunk].length} ký tự, tối đa 10`);
  }
}

export function wordParts(word: VocabWord): string[] {
  const forms = [word.word, word.kana];
  if (word.verbForms) {
    const f = word.verbForms;
    forms.push(f.dictionary, f.dictionaryKana, f.masu, f.masuKana);
  }
  return forms
    .flatMap((form) => {
      const plain = stripFurigana(form);
      return [plain.replace(/\[[^\]]*\]/gu, ''), plain.replace(/[[\]]/gu, '')];
    })
    .flatMap((variant) => {
      const compact = variant.replace(/[「」『』\s　]/gu, '');
      return [compact, compact.replace(/[。、？！?!…]/gu, '')];
    })
    .flatMap((variant) => variant.split(/[（）()／・〜～]/u))
    .filter(Boolean);
}

const POTENTIAL_TAIL: Record<string, string> = { う: 'え', く: 'け', ぐ: 'げ', す: 'せ', つ: 'て', ぬ: 'ね', ぶ: 'べ', む: 'め', る: 'れ' };

const NEED_FROM_LESSON = 20;
const BRING_FROM_LESSON = 17;

export interface Scope {
  lesson: number;
  parts: string[];
  basics: Set<string>;
  phrases: string[];
}

export function buildScope(words: VocabWord[], extra: string[] = [], lesson = 0): Scope {
  const parts = new Set(extra);
  const basics = new Set(extra);
  for (const word of words) {
    for (const part of wordParts(word)) {
      parts.add(part);
      basics.add(part);
    }
    const dictionary = word.verbForms && stripFurigana(word.verbForms.dictionary).replace(/\[.*$/u, '').replaceAll(' ', '');
    if (dictionary && lesson >= FORM_LESSON.potential && word.type === 'verb-godan') {
      for (const form of dictionary.split('・')) basics.add(`${form.slice(0, -1)}${POTENTIAL_TAIL[form.slice(-1)]}る`);
    }
    const stem = word.verbForms && stripFurigana(word.verbForms.masu).replace(/ます(\[.*)?$/u, '').replaceAll(' ', '');
    if (stem && stem.length > 1 && lesson >= 49) for (const form of [stem, `お${stem}`]) parts.add(form);
    if (dictionary && dictionary.length > 2 && dictionary.endsWith('する')) {
      basics.add(dictionary.slice(0, -2));
      parts.add(dictionary.slice(0, -2));
      basics.add('する');
    }
  }
  for (const word of words) {
    if (word.verbForms) stripFurigana(word.word).replace(/\[.*$/u, '').split(/ |(?<=を)/u).forEach((part) => basics.add(part.replace(/[をがに]$/u, '')));
  }
  const phrases = words.filter((w) => w.type === 'expression').flatMap(wordParts);
  return { lesson, parts: [...parts], basics, phrases };
}

export async function wordsUpTo(lesson: number): Promise<VocabWord[]> {
  const words: VocabWord[] = [];
  for (let n = 1; n <= lesson; n++) words.push(...(await loadVocab(n)));
  return words;
}

export interface Placed {
  token: IpadicFeatures;
  start: number;
  end: number;
}

export function place(text: string): Placed[] {
  let pos = 0;
  const placed = tokenizer.tokenize(text).map((token) => {
    const start = pos;
    pos += token.surface_form.length;
    return { token, start, end: pos };
  });
  assert.equal(pos, text.length, `kuromoji không phủ hết câu: ${text}`);
  return placed;
}

export function spans(text: string, parts: string[]): [number, number][] {
  const found: [number, number][] = [];
  for (const part of parts) {
    for (let i = text.indexOf(part); i !== -1; i = text.indexOf(part, i + 1)) found.push([i, i + part.length]);
  }
  return found;
}

const FREE_POS = new Set(['助詞', '助動詞', '記号', '接頭詞']);

export function isCopulaAru(placed: Placed[], i: number): boolean {
  if (placed[i]?.token.basic_form !== 'ある') return false;
  const prev = placed[i - 1]?.token.surface_form;
  return prev === 'じゃ' || prev === 'では' || (prev === 'は' && placed[i - 2]?.token.surface_form === 'で');
}

export function outOfScope(text: string, scope: Scope): string[] {
  const covered = Array<boolean>(text.length).fill(false);
  for (const [s, e] of spans(text, scope.parts)) covered.fill(true, s, e);
  const placed = place(text);
  const taughtLater = (from: number) => scope.lesson > 0 && scope.lesson < from;
  return placed
    .filter(({ token, start, end }, i) => {
      const isNeed = token.surface_form === 'いり' || (token.surface_form === 'はいり' && placed[i - 1]?.token.pos === '名詞');
      if (token.pos === '動詞' && isNeed && taughtLater(NEED_FROM_LESSON)) return true;
      if (/^[来行]/u.test(token.surface_form) && text.slice(0, start).endsWith('持って') && taughtLater(BRING_FROM_LESSON)) return true;
      if (FREE_POS.has(token.pos) || token.pos_detail_1 === '数') return false;
      if (/^[一二三四五六七八九十]+月$/u.test(token.surface_form)) return false;
      if (token.pos === '動詞' && token.pos_detail_1 === '接尾' && /^ら?れる$|^さ?せる$/u.test(token.basic_form)) return false;
      if (isCopulaAru(placed, i) || isCopulaAru(placed, i + 1)) return false;
      if (covered.slice(start, end).every(Boolean)) return false;
      if (token.pos === '副詞' && token.surface_form.endsWith('く') && scope.basics.has(`${token.surface_form.slice(0, -1)}い`)) return false;
      if (token.basic_form === '行う' && token.surface_form === '行っ') return !scope.basics.has('行く');
      return !scope.basics.has(token.basic_form);
    })
    .map(({ token }) => token.surface_form);
}

export const FORM_LESSON = { masu: 4, invite: 6, tai: 13, te: 14, nai: 17, dictionary: 18, ta: 19, plain: 20,
  potential: 27, volitional: 31, imperative: 33, conditional: 35, passive: 37, causative: 48,
} as const;
export type VerbForm = keyof typeof FORM_LESSON;

function laterForm(token: IpadicFeatures, next?: IpadicFeatures, afterNext?: IpadicFeatures): VerbForm | null {
  if (token.conjugated_form === '仮定形' && next?.surface_form === 'ば') {
    return token.basic_form === 'ない' && afterNext?.basic_form === 'なる' ? null : 'conditional';
  }
  if (token.pos !== '動詞' || token.pos_detail_1 !== '自立') return null;
  if (token.conjugated_form === '未然ウ接続') return 'volitional';
  if (token.conjugated_form.startsWith('命令')) return token.basic_form === 'くださる' ? null : 'imperative';
  if (next?.pos_detail_1 !== '接尾') return null;
  if (next.basic_form === 'せる' || next.basic_form === 'させる') return 'causative';
  if (next.basic_form === 'られる' || (next.basic_form === 'れる' && token.basic_form === '来る')) return 'potential';
  return next.basic_form === 'れる' ? 'passive' : null;
}

export function verbForms(text: string, phrases: string[]): { form: VerbForm; surface: string }[] {
  const found = spans(text, phrases);
  const placed = place(text);
  const forms: { form: VerbForm; surface: string }[] = [];
  placed.forEach(({ token, start, end }, i) => {
    if (found.some(([s, e]) => s <= start && end <= e && e - s > end - start)) return;
    if (isCopulaAru(placed, i)) return;
    const next = placed[i + 1]?.token;
    let form: VerbForm | null = null;
    if (token.pos === '助動詞' && token.conjugated_type === '特殊・ダ') {
      if (token.conjugated_form === '基本形' || token.conjugated_form === '連用タ接続') form = 'plain';
    } else if (token.pos === '形容詞' && token.basic_form === 'ない') form = 'plain';
    else if (token.pos === '動詞' && token.pos_detail_1 === '自立') {
      if (next?.pos === '助動詞' && next.basic_form === 'ます') {
        const [a, b, c] = placed.slice(i + 2, i + 5).map((p) => p.token);
        const invite =
          (next.surface_form === 'ましょ' && a?.surface_form === 'う') ||
          (next.surface_form === 'ませ' && a?.surface_form === 'ん' && b?.surface_form === 'か' && (!c || c.pos === '記号'));
        form = invite ? 'invite' : 'masu';
      } else if (next?.conjugated_type === '特殊・タイ') form = 'tai';
      else if (next?.pos_detail_1 === '接続助詞' && (next.surface_form === 'て' || next.surface_form === 'で')) form = 'te';
      else if (next?.conjugated_type === '特殊・ナイ') form = 'nai';
      else if (next?.conjugated_type === '特殊・タ') form = 'ta';
      else if (token.conjugated_form === '基本形') form = 'dictionary';
    }
    if (form) forms.push({ form, surface: token.surface_form });
    const later = laterForm(token, next, placed[i + 2]?.token);
    if (later) forms.push({ form: later, surface: token.surface_form });
  });
  return forms;
}


export const CHARACTERS = charactersData as Record<string, { voice?: { speaker?: string; style?: string } }>;

const lessonCache = new Map<number, Promise<Lesson>>();
export const lessonOf = (n: number) => {
  if (!lessonCache.has(n)) lessonCache.set(n, loadLesson(n));
  return lessonCache.get(n)!;
};

export async function sourceSentences(from: string): Promise<string[]> {
  const colon = from.indexOf(':');
  const [kind, ref] = [from.slice(0, colon), from.slice(colon + 1)];
  if (kind === 'dialogue') {
    const m = /^(l(\d{2})-[a-z0-9-]+)#(\d+)(?:-(\d+))?$/u.exec(ref);
    assert.ok(m, `from "${from}": cú pháp dialogue:<id>#<n> hoặc #<a>-<b>`);
    const dialogue = ((await lessonOf(Number(m[2]))).dialogues ?? []).find((d) => d.id === m[1]);
    assert.ok(dialogue, `from "${from}": không có hội thoại ${m[1]}`);
    const [a, b] = [Number(m[3]), Number(m[4] ?? m[3])];
    assert.ok(a >= 1 && a <= b && b <= dialogue.lines.length, `from "${from}": dòng ngoài hội thoại`);
    return dialogue.lines.slice(a - 1, b).map((l) => l.jp);
  }
  if (kind === 'example') {
    const m = /^([a-z0-9-]+)#(\d+)$/u.exec(ref);
    assert.ok(m, `from "${from}": cú pháp example:<grammarId>#<n>`);
    for (let n = 1; n <= LAST_LESSON; n++) {
      const point = (await lessonOf(n)).grammar.find((g) => g.id === m[1]);
      if (point) {
        assert.ok(point.examples[Number(m[2])], `from "${from}": không có ví dụ #${m[2]}`);
        return [point.examples[Number(m[2])]!.jp];
      }
    }
    assert.fail(`from "${from}": không có điểm ngữ pháp ${m[1]}`);
  }
  if (kind === 'translation') {
    const found = ALL.translation.items.find((s) => s.id === ref);
    assert.ok(found, `from "${from}": không có câu dịch`);
    return [found.jp];
  }
  if (kind === 'dictation') {
    const found = ALL.dictation.items.find((s) => s.id === ref);
    assert.ok(found, `from "${from}": không có câu nghe chép`);
    return [found.jp];
  }
  return assert.fail(`from "${from}": nguồn lạ`);
}

export function checkSpeaker(speaker: string, at: string): void {
  assert.ok(CHARACTERS[speaker], `${at}: speaker "${speaker}" chưa có trong characters.json`);
  assert.ok(CHARACTERS[speaker].voice?.speaker && CHARACTERS[speaker].voice.style, `${at}: ${speaker} thiếu voice`);
}

export async function checkItem(
  item: DataBase,
  prefix: 'c' | 'd',
  sentences: string[],
  { matchSource = true, vocabIn = sentences, reviewed = true }: { matchSource?: boolean; vocabIn?: string[]; reviewed?: boolean } = {},
): Promise<void> {
  const at = item.id;
  const m = new RegExp(`^${prefix}(\\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*$`, 'u').exec(item.id);
  assert.ok(m, `${at}: id phải dạng ${prefix}NN-…`);
  assert.ok(isLessonNumber(item.lesson), `${at}: lesson không có trong app`);
  assert.equal(Number(m[1]), item.lesson, `${at}: tiền tố id không khớp lesson`);

  const grammar = new Set((await lessonOf(item.lesson)).grammar.map((g) => g.id));
  assert.ok(item.grammarIds.length > 0, `${at}: thiếu grammarIds`);
  for (const id of item.grammarIds) assert.ok(grammar.has(id), `${at}: grammarIds "${id}" không thuộc ngữ pháp bài ${item.lesson}`);

  const words = await wordsUpTo(item.lesson);
  const byId = new Map(words.map((w) => [w.id, w]));
  const scope = buildScope(words, ALLOWED.filter((a) => a.from <= item.lesson).map((a) => a.token), item.lesson);
  const compactText = (jp: string) => stripFurigana(jp).replace(/[ 　]/gu, '');
  const texts = sentences.map(compactText);
  const vocabTexts = vocabIn.map(compactText);
  for (const id of item.vocabIds) {
    const word = byId.get(id);
    assert.ok(word, `${at}: vocabIds ${id} không thuộc bài 1–${item.lesson}`);
    assert.ok(vocabTexts.some((t) => wordParts(word).some((p) => t.includes(p))), `${at}: không câu nào chứa ${id}`);
  }

  sentences.forEach((jp, i) => {
    const where = `${at} câu ${i}`;
    const written = stripFurigana(jp);
    const kana = toKanaSentence(jp);
    assertDialogueSpacing(jp, kana, where);
    assert.doesNotMatch(written, /[[\]{}]/u, `${where}: ngoặc thừa`);
    assert.doesNotMatch(jp, /[0-9０-９]/u, `${where}: dùng chữ số (TTS đọc thừa)`);
    assert.doesNotMatch(kana.replace(IGNORED_IN_READING, ''), KANJI, `${where}: chữ Hán thiếu cách đọc`);
    assert.deepEqual(outOfScope(texts[i]!, scope), [], `${where}: từ ngoài phạm vi bài 1–${item.lesson}`);
    for (const { form, surface } of verbForms(texts[i]!, scope.phrases)) {
      assert.ok(FORM_LESSON[form] <= item.lesson, `${where}: ${surface} dùng thể ${form}, học từ bài ${FORM_LESSON[form]}`);
    }
  });

  if (item.origin === 'reuse') {
    assert.ok(item.from, `${at}: reuse cần from`);
    const source = await sourceSentences(item.from);
    if (matchSource) {
      for (const jp of sentences) assert.ok(source.some((s) => s.includes(jp)),`${at}: câu "${jp}" không khớp nguyên văn nguồn ${item.from}`);
    }
  } else {
    assert.ok(item.origin === 'new' || item.from, `${at}: adapted cần from (khung câu gốc)`);
    if (item.from) await sourceSentences(item.from);
  }
  if (reviewed && needsReview(item)) {
    assert.ok(item.author, `${at}: thiếu author`);
    assert.equal(item.review?.verdict, 'pass', `${at}: thiếu review pass`);
    assert.ok(item.review?.by?.trim(), `${at}: review thiếu by`);
    assert.notEqual(item.review?.by, item.author, `${at}: review phải do người khác author`);
  }
}

export const needsReview = (item: DataBase & { kind?: string }): boolean => item.origin !== 'reuse' || item.kind === 'reading';

export const compact = (text: string) => stripFurigana(text).replace(/[ 　]/gu, '');

export const fingerprint = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export async function problemsOf(...checks: (() => void | Promise<void>)[]): Promise<string[]> {
  const found: string[] = [];
  for (const check of checks) {
    try {
      await check();
    } catch (error) {
      found.push((error instanceof Error ? error.message : String(error)).split('\n')[0]!);
    }
  }
  return found;
}

export const fillLines = (drill: FillDrill, blank?: number, choice?: string, only = false): string[] =>
  drill.lines
    .filter((line) => !only || line.jp.includes(`{${blank}}`))
    .map((line) => line.jp.replace(/\{(\d+)\}/gu, (_, n: string) => (Number(n) === blank ? choice! : drill.blanks[Number(n)]!.answer)));

export const drillLines = (drill: Drill): Line[] =>
  drill.kind === 'fill' ? drill.lines : drill.kind === 'match' ? drill.pairs.flatMap((p) => [p.q, p.a]) : [];

export const drillSentences = (drill: Drill): string[] =>
  drill.kind === 'fill' ? fillLines(drill)
  : drill.kind === 'match' ? drill.pairs.flatMap((p) => [p.q.jp, p.a.jp])
  : [drill.jp];

export function readingOf(jp: string, target: string): string | null {
  const start = stripFurigana(jp).indexOf(target);
  if (start < 0) return null;
  let pos = 0;
  let kana = '';
  let covered = 0;
  for (const { base, ruby } of parseFurigana(jp)) {
    const end = pos + base.length;
    if (pos >= start && end <= start + target.length) {
      kana += ruby ?? base;
      covered += base.length;
    }
    pos = end;
  }
  return covered === target.length ? kana : null;
}

const CONFUSABLE = [['は', 'も'], ['は', 'が'], ['の', 'は']];

export const realSentencesFrom = (drill: FillDrill, i: number, choice: string, known: Set<string>): string[] =>
  fillLines(drill, i, choice, true).filter((text) => known.has(compact(text)));

export async function knownSentences(
  extra: readonly { jp: string }[] = [...ALL.translation.items, ...ALL.dictation.items],
): Promise<Set<string>> {
  const known = new Set<string>(extra.map((s) => compact(s.jp)));
  for (let n = 1; n <= LAST_LESSON; n++) {
    const lesson = await lessonOf(n);
    for (const d of lesson.dialogues ?? []) d.lines.forEach((l) => known.add(compact(l.jp)));
    for (const g of lesson.grammar) g.examples.forEach((e) => known.add(compact(e.jp)));
  }
  return known;
}

const CHOICE_POSITION = /(?:câu|phương án|lựa chọn) (?:đầu|cuối|thứ (?:nhất|hai|ba|tư))(?! (?:tiên|tuần|tháng))|hai (?:câu|phương án) (?:kia|còn lại)/iu;

function checkReadingsShown(id: string, text: string | undefined): void {
  const bare = (text ?? '').match(/[\u4e00-\u9fff々]+(?![\u4e00-\u9fff々]|\[)/gu)?.filter((kanji) => kanji !== '何') ?? [];
  assert.deepEqual(bare, [], `${id}: lời giải thích có chữ Hán chưa ghi cách đọc`);
}

export function checkFill(drill: FillDrill, known: Set<string>): void {
  for (const { cueVi } of drill.blanks) checkReadingsShown(drill.id, cueVi);
  for (const { cueVi } of drill.blanks) assert.doesNotMatch(cueVi ?? '', CHOICE_POSITION, `${drill.id}: cueVi chỉ phương án theo vị trí, trong khi màn học xáo thứ tự`);
  const used = new Set([...drill.lines.map((l) => l.jp).join('').matchAll(/\{(\d+)\}/gu)].map((m) => Number(m[1])));
  assert.equal(used.size, drill.blanks.length, `${drill.id}: số {n} khác số blanks`);
  assert.ok(drill.lines.length >= 1 && drill.lines.length <= 4, `${drill.id}: cần 1–4 dòng`);
  drill.blanks.forEach((blank, i) => {
    const at = `${drill.id} blank ${i}`;
    assert.ok(used.has(i), `${at}: không có {${i}} trong lines`);
    assert.ok(blank.choices.length >= 2 && blank.choices.length <= 4, `${at}: cần 2–4 lựa chọn`);
    assert.equal(new Set(blank.choices).size, blank.choices.length, `${at}: lựa chọn trùng`);
    assert.ok(blank.choices.includes(blank.answer), `${at}: answer không nằm trong choices`);
    for (const a of blank.accept ?? []) assert.ok(blank.choices.includes(a), `${at}: accept "${a}" không nằm trong choices`);
    const accepted = new Set([blank.answer, ...(blank.accept ?? [])]);
    if (CONFUSABLE.some((pair) => pair.every((p) => blank.choices.includes(p)))) assert.ok(blank.cueVi?.trim(), `${at}: cặp dễ nhầm cần cueVi`);
    for (const choice of blank.choices.filter((c) => !accepted.has(c))) {
      assert.deepEqual(realSentencesFrom(drill, i, choice, known), [], `${at}: lựa chọn sai "${choice}" tạo ra câu thật`);
    }
  });
}

export function checkSituation(drill: FillDrill): void {
  if (drill.situationVi === undefined) return;
  assert.ok(drill.situationVi.trim(), `${drill.id}: situationVi rỗng`);
  assert.doesNotMatch(drill.situationVi, /[\u3040-\u30ff\u4e00-\u9fff]/, `${drill.id}: situationVi có chữ Nhật`);
  for (const blank of drill.blanks) {
    for (const text of [blank.answer, ...(blank.accept ?? []), ...blank.choices].map(stripFurigana)) {
      assert.ok(!drill.situationVi.includes(text), `${drill.id}: situationVi chứa lựa chọn "${text}"`);
    }
  }
}

export function checkMatch(drill: MatchDrill): void {
  assert.ok(drill.pairs.length >= 3 && drill.pairs.length <= 5, `${drill.id}: cần 3–5 cặp`);
  for (const side of ['q', 'a'] as const) {
    const jps = drill.pairs.map((p) => compact(p[side].jp));
    assert.equal(new Set(jps).size, jps.length, `${drill.id}: vế ${side} trùng`);
  }
}

export function checkOrder(drill: OrderDrill): void {
  assert.equal(drill.blocks.join(''), compact(drill.jp), `${drill.id}: blocks nối lại khác jp`);
  assert.ok(drill.blocks.length >= 3 && drill.blocks.length <= 6, `${drill.id}: cần 3–6 khối`);
  assert.equal(new Set(drill.blocks).size, drill.blocks.length, `${drill.id}: khối trùng`);
}

export function checkReadingDrill(drill: ReadingDrill): void {
  assert.equal(readingOf(drill.jp, drill.target), drill.answer, `${drill.id}: answer lệch furigana của target`);
  assert.ok(drill.distractors.length >= 2 && drill.distractors.length <= 3, `${drill.id}: cần 2–3 đáp án sai`);
  const all = [drill.answer, ...drill.distractors];
  assert.equal(new Set(all).size, all.length, `${drill.id}: đáp án trùng`);
  for (const kana of all) assert.match(kana, /^[ぁ-ゟー]+$/u, `${drill.id}: "${kana}" phải là hiragana`);
}

export function checkDrillSpeakers(drill: Drill): void {
  for (const line of drillLines(drill)) checkSpeaker(line.speaker, drill.id);
  if ('speaker' in drill && drill.speaker) checkSpeaker(drill.speaker, drill.id);
}

export async function checkDrill(drill: Drill, known: Set<string>, reviewed = true): Promise<string[]> {
  return problemsOf(
    () => checkDrillSpeakers(drill),
    () => checkItem(drill, 'd', drillSentences(drill), { reviewed }),
    () => {
      if (drill.kind === 'fill') {
        checkFill(drill, known);
        checkSituation(drill);
      }
      if (drill.kind === 'match') checkMatch(drill);
      if (drill.kind === 'order') checkOrder(drill);
      if (drill.kind === 'reading') checkReadingDrill(drill);
    },
  );
}

export function checkCheckpointDrill(drill: Drill): void {
  if (drill.use !== 'checkpoint') return;
  assert.ok(drill.kind === 'order' || (drill.kind === 'fill' && drill.blanks.length === 1), `${drill.id}: câu chốt chỉ một ô hoặc xếp câu`);
}

export function checkNotParticleAnswer(drill: Drill): void {
  if (drill.kind !== 'fill') return;
  for (const blank of drill.blanks) assert.ok(!PARTICLE_ROMAJI[blank.answer], `${drill.id}: đáp án "${blank.answer}" là trợ từ đơn, mục tiêu bị chuyển sang particle-*`);
}

const DIGITS = '〇一二三四五六七八九';
const UNITS: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };

export function kanjiToNumber(text: string): number {
  if (!/^[〇一二三四五六七八九十百千万]+$/u.test(text)) return NaN;
  const section = (s: string) => {
    let sum = 0;
    let digit = 0;
    for (const ch of s) {
      if (DIGITS.includes(ch)) digit = digit * 10 + DIGITS.indexOf(ch);
      else {
        sum += (digit || 1) * UNITS[ch]!;
        digit = 0;
      }
    }
    return sum + digit;
  };
  const [high, low] = text.includes('万') ? text.split('万') as [string, string] : [null, text];
  return (high === null ? 0 : (high === '' ? 1 : section(high)) * 10000) + section(low);
}

export function numbersIn(jps: string[]): { value: number; unit: string }[] {
  return jps.flatMap((jp) => [...stripFurigana(jp).matchAll(/([〇一二三四五六七八九十百千万]+)(歳|円)/gu)]
    .map((m) => ({ value: kanjiToNumber(m[1]!), unit: m[2]! })));
}

export async function comprehensionLines(item: ComprehensionItem): Promise<{ speaker: string; jp: string }[]> {
  const { source } = item;
  if (source.kind === 'lines') return source.lines;
  const lesson = Number(/^l(\d{2})-/u.exec(source.dialogueId)?.[1]);
  const dialogue = ((await lessonOf(lesson)).dialogues ?? []).find((d) => d.id === source.dialogueId);
  assert.ok(dialogue, `${item.id}: không có hội thoại ${source.dialogueId}`);
  assert.ok(source.from >= 1 && source.from <= source.to && source.to <= dialogue.lines.length, `${item.id}: dòng ${source.from}-${source.to} ngoài hội thoại`);
  return dialogue.lines.slice(source.from - 1, source.to);
}

export function checkComprehensionOptions(item: ComprehensionItem, publicDir: string): void {
  assert.ok(item.questionVi.trim(), `${item.id}: thiếu questionVi`);
  assert.ok(item.explanationVi?.trim(), `${item.id}: thiếu explanationVi`);
  assert.ok(item.explanationVi!.replace(/\[[^\]]*\]/gu, '').length <= 200, `${item.id}: explanationVi quá dài`);
  checkReadingsShown(item.id, item.explanationVi);
  if (item.mode === 'number') {
    assert.equal(item.options, undefined, `${item.id}: number không có options`);
    assert.equal(item.answerId, undefined, `${item.id}: number không có answerId`);
    assert.ok(item.answerNumber, `${item.id}: thiếu answerNumber`);
    assert.ok(Number.isInteger(item.answerNumber.value) && item.answerNumber.value > 0 && item.answerNumber.value <= 99_999_999, `${item.id}: value không hợp lệ`);
    return;
  }
  assert.equal(item.answerNumber, undefined, `${item.id}: ${item.mode} không có answerNumber`);
  const options = item.options ?? [];
  assert.ok(options.length >= 2 && options.length <= 4, `${item.id}: cần 2–4 lựa chọn`);
  assert.equal(new Set(options.map((o) => o.id)).size, options.length, `${item.id}: id lựa chọn trùng`);
  assert.ok(options.some((o) => o.id === item.answerId), `${item.id}: answerId không thuộc options`);
  for (const option of options) {
    assert.equal(option.kind, item.mode, `${item.id}: lựa chọn ${option.id} khác mode`);
    if (option.kind !== 'picture') continue;
    assert.doesNotThrow(() => validateIllustrationAsset(option.image), `${item.id}: tranh ${option.id} không hợp lệ`);
    assert.ok(option.image.alt.vi.trim(), `${item.id}: tranh ${option.id} thiếu alt`);
    assert.ok(existsSync(path.join(publicDir, option.image.src)), `${item.id}: thiếu file ${option.image.src}`);
  }
}

export async function checkComprehensionNumber(item: ComprehensionItem): Promise<void> {
  if (item.mode !== 'number') return;
  const { value, unit } = item.answerNumber!;
  const heard = numbersIn((await comprehensionLines(item)).map((l) => l.jp));
  assert.ok(heard.some((n) => n.value === value && n.unit === unit), `${item.id}: không nghe được ${value}${unit} trong câu thoại`);
}

export async function checkComprehensionContent(item: ComprehensionItem, reviewed = true): Promise<void> {
  const lines = await comprehensionLines(item);
  for (const line of lines) checkSpeaker(line.speaker, item.id);
  const optionTexts = (item.options ?? []).flatMap((o) => (o.kind === 'text' ? [o.jp] : []));
  const own = item.source.kind === 'lines' ? [...lines.map((l) => l.jp), ...optionTexts] : optionTexts;
  await checkItem(item, 'c', own, { matchSource: false, vocabIn: [...lines.map((l) => l.jp), ...optionTexts], reviewed });
}

export async function checkComprehension(item: ComprehensionItem, publicDir: string, reviewed = true): Promise<string[]> {
  return problemsOf(
    () => checkComprehensionContent(item, reviewed),
    () => checkComprehensionOptions(item, publicDir),
    () => checkComprehensionNumber(item),
  );
}

export interface DictationDraftSentence {
  id: string;
  lesson: number;
  minimumLesson: number;
  jp: string;
  vi: string;
  vocabId?: string;
  grammarId?: string;
  exampleIndex?: number;
  grammarSnapshot?: string;
  vocabulary: string[];
}

export interface DictationEvidence {
  lesson: number;
  id: string;
  word: string;
  kana: string;
  verbForms: unknown;
}

export async function checkDictation(
  s: DictationDraftSentence,
  evidence: Record<string, DictationEvidence>,
): Promise<string[]> {
  return problemsOf(
    async () => {
      const m = /^l(\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*$/u.exec(s.id);
      assert.ok(m, `${s.id}: id phải dạng lNN-…`);
      assert.ok(isLessonNumber(s.lesson), `${s.id}: lesson không có trong app`);
      assert.equal(Number(m[1]), s.lesson, `${s.id}: tiền tố id không khớp lesson`);
      assert.ok(s.vi?.trim(), `${s.id}: thiếu vi`);
      const lessons = s.vocabulary.map((ref) => Number(ref.split(':')[0]));
      assert.equal(s.minimumLesson, Math.max(s.lesson, ...lessons), `${s.id}: minimumLesson phải là max(lesson, bài của từ)`);
      const length = [...compact(s.jp)].length;
      assert.ok(length >= 6 && length <= 25, `${s.id}: dài ${length} ký tự, cần 6–25`);
    },
    async () => {
      if (s.vocabId !== undefined) {
        const word = (await loadVocab(s.lesson)).find((w) => w.id === s.vocabId);
        assert.ok(word?.example, `${s.id}: không có ví dụ từ ${s.vocabId}`);
        assert.equal(s.jp, word.example.jp, `${s.id}: câu khác ví dụ từ nguồn`);
        assert.equal(s.vi, word.example.translation.vi, `${s.id}: nghĩa khác ví dụ từ nguồn`);
        return;
      }
      const grammar = (await lessonOf(s.lesson)).grammar.find((g) => g.id === s.grammarId);
      assert.ok(grammar, `${s.id}: cần vocabId hoặc grammarId thuộc bài ${s.lesson}`);
      const example = grammar.examples[s.exampleIndex ?? -1];
      assert.ok(example, `${s.id}: không có exampleIndex ${s.exampleIndex}`);
      assert.equal(s.jp, example.jp, `${s.id}: câu khác ví dụ ngữ pháp nguồn`);
      assert.equal(s.vi, example.translation.vi, `${s.id}: nghĩa khác ví dụ ngữ pháp nguồn`);
      assert.equal(s.grammarSnapshot, fingerprint({ pattern: grammar.pattern, explanation: grammar.explanation }), `${s.id}: grammarSnapshot không khớp mẫu ngữ pháp`);
    },
    async () => {
      for (const ref of s.vocabulary) {
        const reference = evidence[ref];
        assert.ok(reference, `${s.id}: thiếu bằng chứng từ vựng ${ref}`);
        const word = (await loadVocab(reference.lesson)).find((w) => w.id === reference.id);
        assert.ok(word, `${s.id}: ${ref} không có trong bài ${reference.lesson}`);
        assert.deepEqual(
          { word: word.word, kana: word.kana, verbForms: word.verbForms ?? null },
          { word: reference.word, kana: reference.kana, verbForms: reference.verbForms ?? null },
          `${s.id}: ${ref} khác từ nguồn`,
        );
      }
    },
    () => {
      const kana = toKanaSentence(s.jp);
      assert.ok(!containsKanji(kana), `${s.id}: thiếu cách đọc`);
      assert.doesNotMatch(kana, /[\[\]0-9０-９A-Za-z]/u, `${s.id}: notation hoặc số chưa kiểm đọc`);
      assertDialogueSpacing(s.jp, kana, s.id);
    },
    async () => {
      const scope = buildScope(await wordsUpTo(s.minimumLesson), ALLOWED.filter((a) => a.from <= s.minimumLesson).map((a) => a.token), s.minimumLesson);
      const text = compact(s.jp);
      assert.deepEqual(outOfScope(text, scope), [], `${s.id}: từ ngoài phạm vi bài 1–${s.minimumLesson}`);
      for (const { form, surface } of verbForms(text, scope.phrases)) {
        assert.ok(FORM_LESSON[form] <= s.minimumLesson, `${s.id}: ${surface} dùng thể ${form}, học từ bài ${FORM_LESSON[form]}`);
      }
    },
  );
}

export const wrongKuruReadings = (text: string): string[] =>
  text.match(/来\[(?:こ\](?=[まてたちに])|き\](?=[なられるいよ])|く\](?=[^るれ*])).{0,6}/gu) ?? [];

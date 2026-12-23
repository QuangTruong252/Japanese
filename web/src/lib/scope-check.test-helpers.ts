import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import kuromoji from 'kuromoji';
import type { IpadicFeatures, Tokenizer } from 'kuromoji';
import { stripFurigana, toKanaSentence } from './japanese.ts';
import { loadLesson, loadVocab } from './lessons.ts';
import { DICTATION_SENTENCES } from './dictation.ts';
import { TRANSLATION_SENTENCES } from './translation-data.ts';
import charactersData from '../data/n5/characters.json' with { type: 'json' };
import type { Lesson, VocabWord } from '../types/index.ts';
import type { DataBase } from '../types/drills.ts';
import { isLessonNumber, LAST_LESSON } from './lesson-range.ts';

// Bộ kiểm phạm vi từ/thể động từ dùng chung cho mọi test dữ liệu tiếng Nhật (hội thoại, bài tập, nghe hiểu).
// kuromoji chỉ được import ở test và helper test (devDependency): app không import nên không vào bundle.
const dicPath = path.join(path.dirname(createRequire(import.meta.url).resolve('kuromoji/package.json')), 'dict');
export const tokenizer = await new Promise<Tokenizer<IpadicFeatures>>((resolve, reject) => {
  kuromoji.builder({ dicPath }).build((err, built) => (err ? reject(err) : resolve(built)));
});

/** Từ ngoài từ vựng được phép dùng trong hội thoại; `from` là bài đầu tiên được dùng. */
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

/**
 * Các cách viết của một từ để tìm trong câu thoại: tách theo 〜 và cách viết thay thế
 * (`こちらは〜さんです` → こちらは, さんです; `トイレ（お手洗い）` → トイレ, お手洗い), ngoặc tùy chọn
 * lấy cả hai bản (`[どうも]ありがとう` → ありがとう, どうもありがとう), có và không có dấu câu.
 */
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

export interface Scope {
  /** Cách viết được tìm theo vùng trong câu */
  parts: string[];
  /** Dạng gốc (basic_form của kuromoji) được chấp nhận cho token đã chia */
  basics: Set<string>;
  /**
   * Cách viết của câu giao tiếp: động từ bên trong là cụm học thuộc nên không tính thể. Không lấy từ
   * mọi từ vựng vì cách viết của động từ (勉強する) hay danh từ kana ngắn (した) sẽ che thể của chính nó.
   */
  phrases: string[];
}

/** `lesson`: từ bài dạy thể khả năng, động từ nhóm 1 đã học được dùng ở thể đó (話せる của 話す). */
export function buildScope(words: VocabWord[], extra: string[] = [], lesson = 0): Scope {
  const parts = new Set(extra);
  const basics = new Set(extra);
  for (const word of words) {
    for (const part of wordParts(word)) {
      parts.add(part);
      basics.add(part);
    }
    // kuromoji tách động từ する ghép (勉強する) thành danh từ 勉強 + động từ する.
    // Bỏ ghi chú kết hợp ở cuối (連絡する[学校に〜]) để còn thấy đuôi する.
    const dictionary = word.verbForms && stripFurigana(word.verbForms.dictionary).replace(/\[.*$/u, '').replaceAll(' ', '');
    if (dictionary && lesson >= FORM_LESSON.potential && word.type === 'verb-godan') {
      for (const form of dictionary.split('・')) basics.add(`${form.slice(0, -1)}${POTENTIAL_TAIL[form.slice(-1)]}る`);
    }
    // Kính ngữ お〜に なる / お〜する (bài 49–50) dùng gốc ます như danh từ; kuromoji gộp luôn cả お.
    const stem = word.verbForms && stripFurigana(word.verbForms.masu).replace(/ます(\[.*)?$/u, '').replaceAll(' ', '');
    if (stem && stem.length > 1 && lesson >= 49) for (const form of [stem, `お${stem}`]) parts.add(form);
    if (dictionary && dictionary.length > 2 && dictionary.endsWith('する')) {
      basics.add(dictionary.slice(0, -2));
      parts.add(dictionary.slice(0, -2));
      basics.add('する');
    }
  }
  // Cụm động từ (目が 覚める): kuromoji tách rời nên từng phần của cụm cũng tính là đã học.
  for (const word of words) {
    if (word.verbForms) stripFurigana(word.word).replace(/\[.*$/u, '').split(/ |(?<=を)/u).forEach((part) => basics.add(part.replace(/[をがに]$/u, '')));
  }
  const phrases = words.filter((w) => w.type === 'expression').flatMap(wordParts);
  return { parts: [...parts], basics, phrases };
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

// Trợ từ, trợ động từ, ký hiệu, tiền tố お/ご và số không phải từ vựng riêng.
const FREE_POS = new Set(['助詞', '助動詞', '記号', '接頭詞']);

/**
 * あり của じゃありません / ではありません là phủ định của です (bài 1), không phải động từ ある (bài 9).
 * kuromoji tách あり thành động từ ある; sau の nó gộp じゃ hoặc では thành một token 接続詞
 * (私のじゃありません, 私のではありません), sau danh từ thì tách で + は (学生ではありません).
 */
export function isCopulaAru(placed: Placed[], i: number): boolean {
  if (placed[i]?.token.basic_form !== 'ある') return false;
  const prev = placed[i - 1]?.token.surface_form;
  return prev === 'じゃ' || prev === 'では' || (prev === 'は' && placed[i - 2]?.token.surface_form === 'で');
}

/**
 * Token nội dung có ký tự nằm ngoài mọi từ vựng xuất hiện trong câu, và dạng gốc cũng ngoài phạm vi.
 * So theo ký tự vì kuromoji có khi gộp hai từ đã học thành một token (中国人 = 中国 + 〜人).
 */
export function outOfScope(text: string, scope: Scope): string[] {
  const covered = Array<boolean>(text.length).fill(false);
  for (const [s, e] of spans(text, scope.parts)) covered.fill(true, s, e);
  const placed = place(text);
  return placed
    .filter(({ token, start, end }, i) => {
      if (FREE_POS.has(token.pos) || token.pos_detail_1 === '数') return false;
      // kuromoji coi 二月 là một danh từ riêng; 〜月 học ở bài 5.
      if (/^[一二三四五六七八九十]+月$/u.test(token.surface_form)) return false;
      // Đuôi れる・られる・せる・させる là thể động từ, không phải từ riêng; `verbForms` kiểm bài học của nó.
      if (token.pos === '動詞' && token.pos_detail_1 === '接尾' && /^ら?れる$|^さ?せる$/u.test(token.basic_form)) return false;
      // ある của phủ định です và token じゃ/では đứng ngay trước nó là ngữ pháp, không phải từ riêng.
      if (isCopulaAru(placed, i) || isCopulaAru(placed, i + 1)) return false;
      if (covered.slice(start, end).every(Boolean)) return false;
      // 行って, 行った viết giống nhau ở 行く và 行う; kuromoji hay chọn 行う.
      // kuromoji coi 正しく là một phó từ riêng, không quy về 正しい.
      if (token.pos === '副詞' && token.surface_form.endsWith('く') && scope.basics.has(`${token.surface_form.slice(0, -1)}い`)) return false;
      if (token.basic_form === '行う' && token.surface_form === '行っ') return !scope.basics.has('行く');
      return !scope.basics.has(token.basic_form);
    })
    .map(({ token }) => token.surface_form);
}

/**
 * Bài đầu tiên học mỗi thể; dùng sớm hơn là vượt chương trình. Chỉ đọc token động từ và だ/ない nên
 * không kiểm: tính từ quá khứ 〜かった (bài 12), tính từ 〜くて (bài 16), tính từ thể thường (bài 20);
 * 〜たり (bài 19) không bị nhận là thể た; động từ thể thường cuối câu tính là thể từ điển (bài 18) chứ
 * không phải văn thể thường (bài 20). Chấp nhận được vì người duyệt vẫn đọc ngữ pháp từng câu; gate chỉ
 * cần chặn thể động từ, chỗ dễ vượt bài nhất.
 *
 * Từ `potential` là thể của N4. Khả năng của động từ nhóm 1 (話せる) không có ở đây: kuromoji coi đó là một
 * động từ riêng nên `outOfScope` đã bắt.
 */
export const FORM_LESSON = { masu: 4, invite: 6, tai: 13, te: 14, nai: 17, dictionary: 18, ta: 19, plain: 20,
  potential: 27, volitional: 31, imperative: 33, conditional: 35, passive: 37, causative: 48,
} as const;
export type VerbForm = keyof typeof FORM_LESSON;

/** Thể học từ bài 27 trở đi; tính riêng vì đi kèm được với thể khác (食べられます vừa là khả năng vừa là ます). */
function laterForm(token: IpadicFeatures, next?: IpadicFeatures, afterNext?: IpadicFeatures): VerbForm | null {
  if (token.conjugated_form === '仮定形' && next?.surface_form === 'ば') {
    // 〜なければ なりません là mẫu của bài 17.
    return token.basic_form === 'ない' && afterNext?.basic_form === 'なる' ? null : 'conditional';
  }
  if (token.pos !== '動詞' || token.pos_detail_1 !== '自立') return null;
  if (token.conjugated_form === '未然ウ接続') return 'volitional';
  // N を ください học từ bài 2.
  if (token.conjugated_form.startsWith('命令')) return token.basic_form === 'くださる' ? null : 'imperative';
  if (next?.pos_detail_1 !== '接尾') return null;
  if (next.basic_form === 'せる' || next.basic_form === 'させる') return 'causative';
  // 〜られる của nhóm 2 và 来る là khả năng (bài 27) hoặc bị động (bài 37); lấy bài sớm hơn.
  if (next.basic_form === 'られる' || (next.basic_form === 'れる' && token.basic_form === '来る')) return 'potential';
  return next.basic_form === 'れる' ? 'passive' : null;
}

/**
 * Thể động từ trong câu. Token nằm trong một câu giao tiếp dài hơn nó (いらっしゃいませ, 見せてください,
 * 〜から来ました) thuộc cụm học thuộc nên không tính.
 */
export function verbForms(text: string, phrases: string[]): { form: VerbForm; surface: string }[] {
  const found = spans(text, phrases);
  const placed = place(text);
  const forms: { form: VerbForm; surface: string }[] = [];
  placed.forEach(({ token, start, end }, i) => {
    if (found.some(([s, e]) => s <= start && end <= e && e - s > end - start)) return;
    if (isCopulaAru(placed, i)) return;
    const next = placed[i + 1]?.token;
    let form: VerbForm | null = null;
    // だ chỉ tính là thể thường khi đứng cuối câu (だ, だった); な (体言接続) nối tính từ な với danh từ
    // và で (連用形) nối câu là kiến thức bài 8, không phải thể thường của bài 20.
    if (token.pos === '助動詞' && token.conjugated_type === '特殊・ダ') {
      if (token.conjugated_form === '基本形' || token.conjugated_form === '連用タ接続') form = 'plain';
    } else if (token.pos === '形容詞' && token.basic_form === 'ない') form = 'plain';
    else if (token.pos === '動詞' && token.pos_detail_1 === '自立') {
      if (next?.pos === '助動詞' && next.basic_form === 'ます') {
        // Rủ rê 〜ましょう (ましょ + う) và 〜ませんか cuối câu (ませ + ん + か) học ở bài 6, sau ます thường.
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

// --- Kiểm chung cho dữ liệu bài tập và nghe hiểu (drills.json, comprehension.json) ---

export const CHARACTERS = charactersData as Record<string, { voice?: { speaker?: string; style?: string } }>;

const lessonCache = new Map<number, Promise<Lesson>>();
export const lessonOf = (n: number) => {
  if (!lessonCache.has(n)) lessonCache.set(n, loadLesson(n));
  return lessonCache.get(n)!;
};

/** Câu nguồn (nguyên văn, kể cả furigana) mà `from` trỏ tới; ném lỗi khi không tìm được. */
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
    const found = TRANSLATION_SENTENCES.find((s) => s.id === ref);
    assert.ok(found, `from "${from}": không có câu dịch`);
    return [found.jp];
  }
  if (kind === 'dictation') {
    const found = DICTATION_SENTENCES.find((s) => s.id === ref);
    assert.ok(found, `from "${from}": không có câu nghe chép`);
    return [found.jp];
  }
  return assert.fail(`from "${from}": nguồn lạ`);
}

export function checkSpeaker(speaker: string, at: string): void {
  assert.ok(CHARACTERS[speaker], `${at}: speaker "${speaker}" chưa có trong characters.json`);
  assert.ok(CHARACTERS[speaker].voice?.speaker && CHARACTERS[speaker].voice.style, `${at}: ${speaker} thiếu voice`);
}

/**
 * Kiểm một mục dữ liệu: nguồn gốc, id, ngữ pháp/từ vựng khai báo, và từng câu `jp` đã điền đủ
 * (chữ số, dấu cách, cách đọc, phạm vi từ, thể động từ). `sentences` rỗng khi mục không có câu Nhật riêng.
 */
export async function checkItem(
  item: DataBase,
  prefix: 'c' | 'd',
  sentences: string[],
  { matchSource = true, vocabIn = sentences }: { matchSource?: boolean; vocabIn?: string[] } = {},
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
      // Một dòng thoại có thể gồm nhiều câu, nên chấp nhận câu là đoạn nguyên văn của dòng nguồn.
      for (const jp of sentences) assert.ok(source.some((s) => s.includes(jp)),`${at}: câu "${jp}" không khớp nguyên văn nguồn ${item.from}`);
    }
  } else {
    assert.ok(item.origin === 'new' || item.from, `${at}: adapted cần from (khung câu gốc)`);
    if (item.from) await sourceSentences(item.from);
  }
  if (needsReview(item)) {
    assert.ok(item.author, `${at}: thiếu author`);
    assert.equal(item.review?.verdict, 'pass', `${at}: thiếu review pass`);
    assert.ok(item.review?.by?.trim(), `${at}: review thiếu by`);
    assert.notEqual(item.review?.by, item.author, `${at}: review phải do người khác author`);
  }
}

/** adapted/new luôn cần review; reuse cần khi mục có phần tự soạn (đáp án sai của reading). */
export const needsReview = (item: DataBase & { kind?: string }): boolean => item.origin !== 'reuse' || item.kind === 'reading';

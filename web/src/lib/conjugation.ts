import type { ConjugationMeta, Lesson, QuestionItem, VocabWord } from '../types/index.ts';
import verbsN5 from '../data/n5/verbs/verbs.json' with { type: 'json' };
import verbsN4 from '../data/n4/verbs/verbs.json' with { type: 'json' };
import { normalizeJapaneseInput } from './japanese.ts';
import { shuffle } from './practice.ts';

interface RawVerb {
  id: string;
  group: 1 | 2 | 3;
  verb: string;
  masu: string;
  te: string;
  dictionary: string;
  nai?: string;
  ta: string;
  meaning: { vi: string; en?: string };
  lesson: number;
}

type VerbFormId =
  | 'masen'
  | 'mashita'
  | 'masendeshita'
  | 'tai'
  | 'takunai'
  | 'te'
  | 'nai'
  | 'dictionary'
  | 'ta'
  | 'nakatta'
  | 'potential'
  | 'nagara'
  | 'volitional'
  | 'imperative'
  | 'prohibitive'
  | 'ba'
  | 'passive'
  | 'causative'
  | 'sonkei'
  | 'kenjou';

type AdjFormId =
  | 'adj-neg'
  | 'adj-past'
  | 'adj-past-neg'
  | 'adj-plain-neg'
  | 'adj-plain-past'
  | 'adj-plain-past-neg';

interface ConjugationSpec {
  itemKey: string;
  formId: string;
  formLabel: string;
  baseDisplay: string;
  baseReading: string;
  groupLabel: string;
  meaningVi: string;
  sourceLesson: number;
  answer: string;
  distractors: string[];
}

const VERBS = [...verbsN5.verbs, ...verbsN4.verbs] as RawVerb[];
const MIN_VERBS_PER_LESSON = 6;

const pad2 = (n: number): string => String(n).padStart(2, '0');

const VERB_GROUP_LABEL: Record<1 | 2 | 3, string> = {
  1: 'Nhóm 1',
  2: 'Nhóm 2',
  3: 'Nhóm 3',
};

const VERB_FORM_LABEL: Record<VerbFormId, string> = {
  masen: 'Phủ định lịch sự',
  mashita: 'Quá khứ lịch sự',
  masendeshita: 'Quá khứ phủ định lịch sự',
  tai: 'Thể mong muốn (muốn làm)',
  takunai: 'Thể mong muốn phủ định (không muốn làm)',
  te: 'Thể て (nối câu, yêu cầu)',
  nai: 'Thể phủ định thường',
  dictionary: 'Thể từ điển (nguyên thể)',
  ta: 'Thể quá khứ thường',
  nakatta: 'Quá khứ phủ định thường',
  potential: 'Thể khả năng (làm được)',
  nagara: 'Vừa làm việc này vừa làm việc khác',
  volitional: 'Thể ý chí (rủ, định làm)',
  imperative: 'Thể mệnh lệnh (hãy làm)',
  prohibitive: 'Thể cấm chỉ (cấm làm)',
  ba: 'Thể điều kiện (nếu làm)',
  passive: 'Thể bị động (bị, được)',
  causative: 'Thể sai khiến (bắt làm, cho làm)',
  sonkei: 'Kính ngữ, dạng giống bị động',
  kenjou: 'Khiêm nhường (để tôi làm cho ạ)',
};

const ADJ_I_FORM_LABEL: Record<AdjFormId, string> = {
  'adj-neg': 'Phủ định lịch sự tính từ い',
  'adj-past': 'Quá khứ lịch sự tính từ い',
  'adj-past-neg': 'Quá khứ phủ định lịch sự tính từ い',
  'adj-plain-neg': 'Phủ định thường tính từ い',
  'adj-plain-past': 'Quá khứ thường tính từ い',
  'adj-plain-past-neg': 'Quá khứ phủ định thường tính từ い',
};

const ADJ_NA_FORM_LABEL: Record<AdjFormId, string> = {
  'adj-neg': 'Phủ định lịch sự tính từ な',
  'adj-past': 'Quá khứ lịch sự tính từ な',
  'adj-past-neg': 'Quá khứ phủ định lịch sự tính từ な',
  'adj-plain-neg': 'Phủ định thường tính từ な',
  'adj-plain-past': 'Quá khứ thường tính từ な',
  'adj-plain-past-neg': 'Quá khứ phủ định thường tính từ な',
};

/**
 * Làm sạch chuỗi hiển thị cho đề bài: lấy vế đầu trước `・` và bỏ ghi chú kết hợp `[...〜...]`
 * (hỗ trợ ngoặc lồng furigana như `多[おお]い[人[ひと]が〜]`), giữ nguyên furigana `漢字[かな]`.
 */
export function cleanDisplayWord(raw: string): string {
  const head = raw.trim();
  let out = '';
  let i = 0;

  while (i < head.length) {
    if (head[i] !== '[') {
      out += head[i];
      i++;
      continue;
    }

    let depth = 0;
    let end = i;
    while (end < head.length) {
      if (head[end] === '[') depth++;
      else if (head[end] === ']') {
        depth--;
        if (depth === 0) break;
      }
      end++;
    }

    if (depth === 0) {
      const bracketed = head.slice(i, end + 1);
      if (!bracketed.includes('〜')) {
        out += bracketed;
      }
      i = end + 1;
    } else {
      out += head[i];
      i++;
    }
  }

  // Cắt `・` sau khi đã bỏ ngoặc, vì trong ngoặc cũng có `・` (`焼[や]けます[パンが〜・肉[にく]が〜]`).
  return out.split('・')[0]!.trim();
}

function verbStem(v: RawVerb): string {
  return v.masu.endsWith('ます') ? v.masu.slice(0, -2) : v.masu;
}

function verbNai(v: RawVerb): string {
  // 3 mục `あります` trong verbs.json không ghi trường `nai` vì dạng phủ định ngắn là `ない`.
  return v.nai ?? 'ない';
}

/** Đuôi thể ます của nhóm 1 (hàng い) sang hàng え: かき → かける. */
const E_ROW: Record<string, string> = { い: 'え', き: 'け', ぎ: 'げ', し: 'せ', ち: 'て', び: 'べ', み: 'め', り: 'れ', に: 'ね' };

/** Đuôi thể ます của nhóm 1 (hàng い) sang hàng お: かき → かこう. */
const O_ROW: Record<string, string> = { い: 'お', き: 'こ', ぎ: 'ご', し: 'そ', ち: 'と', び: 'ぼ', み: 'も', り: 'ろ', に: 'の' };

/** Động từ tự nó đã chỉ khả năng, chỉ trạng thái, hoặc hầu như không ai dùng ở thể khả năng (ひらける). */
const NO_POTENTIAL = new Set(['みえます', 'きこえます', 'できます', 'わかります', 'あります', 'かかります', 'うれます', 'ひらきます']);

const isKuru = (v: RawVerb): boolean => v.group === 3 && v.dictionary.endsWith('くる');

function verbAnswer(v: RawVerb, form: VerbFormId): string {
  const stem = verbStem(v);
  switch (form) {
    case 'masen':
      return `${stem}ません`;
    case 'mashita':
      return `${stem}ました`;
    case 'masendeshita':
      return `${stem}ませんでした`;
    case 'tai':
      return `${stem}たい`;
    case 'takunai':
      return `${stem}たくない`;
    case 'te':
      return v.te;
    case 'nai':
      return verbNai(v);
    case 'dictionary':
      return v.dictionary;
    case 'ta':
      return v.ta;
    case 'nakatta': {
      const nai = verbNai(v);
      return `${nai.slice(0, -1)}かった`;
    }
    case 'potential': {
      if (v.group === 1) return `${stem.slice(0, -1)}${E_ROW[stem.slice(-1)]}る`;
      if (v.group === 2) return `${stem}られる`;
      return stem.endsWith('き') ? `${stem.slice(0, -1)}こられる` : `${stem.slice(0, -1)}できる`;
    }
    case 'nagara':
      return `${stem}ながら`;
    case 'volitional':
      if (v.group === 1) return `${stem.slice(0, -1)}${O_ROW[stem.slice(-1)]}う`;
      return isKuru(v) ? `${stem.slice(0, -1)}こよう` : `${stem}よう`;
    case 'imperative':
      if (v.group === 1) return `${stem.slice(0, -1)}${E_ROW[stem.slice(-1)]}`;
      return isKuru(v) ? `${stem.slice(0, -1)}こい` : `${stem}ろ`;
    case 'prohibitive':
      return `${v.dictionary}な`;
    case 'ba':
      return `${v.dictionary.slice(0, -1)}${v.group === 1 ? E_ROW[stem.slice(-1)] : 'れ'}ば`;
    case 'passive':
    case 'causative': {
      const [g1, others] = form === 'passive' ? ['れる', 'られる'] : ['せる', 'させる'];
      const root = verbNai(v).slice(0, -2);
      if (v.group === 3 && !isKuru(v)) return `${root.slice(0, -1)}さ${g1}`;
      return `${root}${v.group === 1 ? g1 : others}`;
    }
    case 'sonkei':
      return `${verbAnswer(v, 'passive').slice(0, -1)}ます`;
    case 'kenjou':
      return `お${stem}します`;
  }
}

function verbDistractors(v: RawVerb, form: VerbFormId, answer: string): string[] {
  const stem = verbStem(v);
  const base1 = stem.slice(0, -1);
  const nai = verbNai(v);
  const candidates: string[] = [];

  switch (form) {
    case 'masen':
      candidates.push(`${stem}ました`, `${stem}ませんでした`, `${stem}ます`, `${stem}ましない`);
      break;
    case 'mashita':
      candidates.push(`${stem}ません`, `${stem}ませんでした`, `${stem}ます`, `${stem}ますた`);
      break;
    case 'masendeshita':
      candidates.push(`${stem}ません`, `${stem}ました`, `${stem}ます`, `${stem}ましなかった`);
      break;
    case 'tai':
      candidates.push(`${stem}たくない`, `${stem}たかった`, `${stem}ました`, `${stem}ますたい`);
      break;
    case 'takunai':
      candidates.push(`${stem}たい`, `${stem}たかった`, `${stem}ませんでした`, `${stem}たない`);
      break;
    case 'te':
      if (v.group === 1) {
        candidates.push(
          `${stem}て`,
          `${base1}って`,
          `${base1}んで`,
          `${base1}いて`,
          `${base1}いで`,
          `${base1}して`,
        );
      } else if (v.group === 2) {
        candidates.push(`${stem}って`, `${stem}んで`, `${stem}いて`, `${stem}して`, `${stem}で`);
      } else if (v.masu.endsWith('きます')) {
        candidates.push(`${base1}こて`, `${stem}って`, `${stem}んで`, `${stem}いて`);
      } else {
        candidates.push(`${stem}って`, `${stem}んで`, `${stem}いて`, `${stem}で`);
      }
      break;
    case 'ta':
      if (v.group === 1) {
        candidates.push(
          `${stem}た`,
          `${base1}った`,
          `${base1}んだ`,
          `${base1}いた`,
          `${base1}いだ`,
          `${base1}した`,
        );
      } else if (v.group === 2) {
        candidates.push(`${stem}った`, `${stem}んだ`, `${stem}いた`, `${stem}した`, `${stem}だ`);
      } else if (v.masu.endsWith('きます')) {
        candidates.push(`${base1}こた`, `${stem}った`, `${stem}んだ`, `${stem}いた`);
      } else {
        candidates.push(`${stem}った`, `${stem}んだ`, `${stem}いた`, `${stem}だ`);
      }
      break;
    case 'nai':
      if (v.masu === 'あります') {
        candidates.push('あらない', 'ありない', 'あわない', 'あるない');
      } else if (v.group === 1) {
        candidates.push(`${stem}ない`, `${v.dictionary}ない`);
        if (stem.endsWith('い')) {
          candidates.push(`${base1}あない`, `${base1}らない`);
        } else {
          candidates.push(`${base1}わない`, `${base1}らない`);
        }
        candidates.push(`${stem}らない`);
      } else if (v.group === 2) {
        candidates.push(`${v.dictionary}ない`, `${stem}らない`, `${stem}わない`, `${stem}かない`);
      } else if (v.masu.endsWith('きます')) {
        candidates.push(`${base1}きない`, `${base1}くない`, `${base1}かない`, `${base1}くらない`);
      } else {
        candidates.push(`${base1}さない`, `${base1}すない`, `${base1}せない`, `${base1}しらない`);
      }
      break;
    case 'dictionary':
      if (v.group === 1) {
        candidates.push(`${stem}る`, `${base1}る`, `${base1}う`, `${base1}く`, `${base1}す`, `${base1}む`);
      } else if (v.group === 2) {
        candidates.push(`${stem}う`, `${stem}く`, `${stem}す`, `${stem}む`, `${stem}つ`);
      } else if (v.masu.endsWith('きます')) {
        candidates.push(`${base1}きる`, `${base1}く`, `${base1}こる`, `${base1}きう`);
      } else {
        candidates.push(`${base1}しる`, `${base1}す`, `${base1}さる`, `${base1}せる`);
      }
      break;
    case 'nakatta': {
      const naiWrongs = verbDistractors(v, 'nai', nai);
      for (const wrong of naiWrongs) {
        if (wrong.endsWith('い')) {
          candidates.push(`${wrong.slice(0, -1)}かった`);
        }
      }
      candidates.push(nai, v.ta, `${nai}かった`, `${stem}なかった`);
      break;
    }
    case 'potential':
      if (v.group === 1) candidates.push(`${stem}られる`, `${stem}れる`, `${nai.slice(0, -2)}られる`);
      else if (v.group === 2) candidates.push(v.dictionary, `${v.dictionary}られる`, `${stem}える`);
      else if (stem.endsWith('き')) candidates.push(`${base1}きられる`, `${base1}くられる`, `${base1}けられる`);
      else candidates.push(`${stem}られる`, `${base1}すられる`, `${base1}でられる`);
      break;
    case 'nagara':
      candidates.push(`${v.dictionary}ながら`, `${v.te}ながら`, `${v.ta}ながら`);
      break;
    case 'volitional':
      if (v.group === 1) candidates.push(`${stem}よう`, `${v.dictionary}よう`, `${base1}${E_ROW[stem.slice(-1)]}う`);
      else if (v.group === 2) candidates.push(`${v.dictionary}よう`, `${stem}ろう`, `${stem}おう`);
      else if (isKuru(v)) candidates.push(`${base1}きよう`, `${base1}くよう`, `${base1}こう`);
      else candidates.push(`${base1}すよう`, `${base1}そう`, `${base1}さよう`);
      break;
    case 'imperative':
      if (v.group === 1) candidates.push(`${stem}ろ`, `${v.dictionary}ろ`, `${nai.slice(0, -2)}ろ`);
      else if (v.group === 2) candidates.push(`${stem}れ`, `${v.dictionary}ろ`, `${stem}え`);
      else if (isKuru(v)) candidates.push(`${base1}きろ`, `${base1}くろ`, `${base1}これ`);
      else candidates.push(`${base1}すろ`, `${base1}しれ`, `${base1}され`);
      break;
    case 'prohibitive':
      candidates.push(`${nai}な`, `${v.te}な`, `${v.ta}な`);
      break;
    case 'ba':
      if (v.group === 1) candidates.push(`${v.dictionary}れば`, `${stem}ば`, `${nai.slice(0, -2)}ば`);
      else if (v.group === 2) candidates.push(`${stem}ば`, `${v.dictionary}ば`, `${stem}ろば`);
      else if (isKuru(v)) candidates.push(`${base1}きれば`, `${base1}これば`, `${base1}くば`);
      else candidates.push(`${base1}しれば`, `${base1}すば`, `${base1}せば`);
      break;
    case 'passive':
    case 'causative': {
      const [wrong, short, long] = form === 'passive' ? ['causative', 'れる', 'られる'] as const : ['passive', 'せる', 'させる'] as const;
      if (v.group === 1) candidates.push(verbAnswer(v, wrong), `${stem}${long}`, `${stem}${short}`);
      else if (v.group === 2) candidates.push(verbAnswer(v, wrong), `${stem}${short}`, `${v.dictionary}${long}`);
      else candidates.push(verbAnswer(v, wrong), `${stem}${long}`, `${base1}${isKuru(v) ? 'く' : 'す'}${long}`);
      break;
    }
    case 'sonkei':
      candidates.push(...verbDistractors(v, 'passive', verbAnswer(v, 'passive')).map((x) => `${x.slice(0, -1)}ます`));
      break;
    case 'kenjou':
      candidates.push(`お${stem}になります`, `お${v.te}します`, `お${v.dictionary}します`);
      break;
  }

  return uniqueDistractors(answer, candidates);
}

/** Đuôi nối thẳng vào thể ます khi chia động từ nhóm 1 như nhóm 2: かき → かきて. */
const AS_GROUP_2: Partial<Record<string, string>> = {
  te: 'て', ta: 'た', nai: 'ない', nakatta: 'なかった', dictionary: 'る', potential: 'られる', volitional: 'よう',
  imperative: 'ろ', ba: 'れば', passive: 'られる', causative: 'させる', sonkei: 'られます',
};

/**
 * Đuôi khi chia nhóm 2 như nhóm 1, tức coi る như của 帰る: たべ → たべって. Không có thể khả năng, vì 食べれる
 * nhiều người Nhật vẫn nói nên không chắc là nhầm nhóm; các thể khác vắng mặt vì cách này ra đúng đáp án.
 * Lỗi coi おきます như かきます (→ おく, おいて) không được nhận ra ở đây.
 */
const AS_GROUP_1: Partial<Record<string, string>> = {
  te: 'って', ta: 'った', nai: 'らない', nakatta: 'らなかった', volitional: 'ろう', imperative: 'れ', causative: 'らせる',
};

export interface ConjugationGroupCheck {
  kind: 'verb' | 'adjective';
  /** Bên của đáp án: 0 là nhóm 1 hoặc tính từ い, 1 là nhóm 2 hoặc tính từ な. */
  side: 0 | 1;
  /** true: chia theo luật của bên kia; false: chia đúng. */
  mixedUp: boolean;
}

/**
 * Câu trả lời `given` của một câu `conj-*` là đúng hay chia theo luật của nhóm kia. Trả null khi không kết luận được:
 * sai kiểu khác, nhóm 3, hoặc thể mà hai nhóm chia ra giống nhau (はなして vừa là đáp án vừa là はなし + て).
 */
export function checkConjugationGroup(questionId: string, answer: string, given: string): ConjugationGroupCheck | null {
  const right = normalizeJapaneseInput(answer);
  const typed = normalizeJapaneseInput(given);
  if (/^conj-l\d+-adj-/.test(questionId)) {
    // Mã câu không ghi loại tính từ nên đọc từ đuôi của đáp án. Thử な trước: じゃなかった cũng kết thúc bằng かった.
    const na = /^(.+?)(?:じゃ(?:ない|なかった|ありません(?:でした)?)|でした|だった)$/.exec(right)?.[1];
    const stem = na ?? /^(.+?)(?:くない|くなかった|かった)(?:です)?$/.exec(right)?.[1];
    if (!stem) return null;
    const side = na ? 1 : 0;
    if (typed === right) return { kind: 'adjective', side, mixedUp: false };
    // きれい, きらい hay bị coi là tính từ い nên người học bỏ luôn い: きれくない.
    const bases = na ? [stem, ...(stem.endsWith('い') ? [stem.slice(0, -1)] : [])] : [`${stem}い`, ...(stem === 'よ' ? ['いい'] : [])];
    const otherEnding = na ? /^(?:く|かった)/ : /^(?:じゃ|でした|だった)/;
    const mixedUp = bases.some((base) => typed.startsWith(base) && otherEnding.test(typed.slice(base.length)));
    return mixedUp ? { kind: 'adjective', side, mixedUp } : null;
  }

  const [, id, form] = /^conj-l\d+-(.+)-([a-z]+)-(?:mc|cloze)$/.exec(questionId) ?? [];
  const verb = VERBS.find((v) => v.id === id);
  if (!verb || !form || verb.group === 3) return null;
  const ending = (verb.group === 1 ? AS_GROUP_2 : AS_GROUP_1)[form];
  // Lịch sử cũ có thể trỏ tới mã động từ đã đổi nội dung: đáp án không còn khớp thì không suy ra gì.
  if (!ending || normalizeJapaneseInput(verbAnswer(verb, form as VerbFormId)) !== right) return null;
  const wrong = normalizeJapaneseInput(`${verbStem(verb)}${ending}`);
  if (wrong === right || (typed !== right && typed !== wrong)) return null;
  return { kind: 'verb', side: verb.group === 1 ? 0 : 1, mixedUp: typed === wrong };
}

function isEligibleAdj(w: VocabWord): boolean {
  if (w.type !== 'adjective-i' && w.type !== 'adjective-na') return false;
  if (/[\s　]/.test(w.kana)) return false;
  if (w.type === 'adjective-i' && !w.kana.endsWith('い')) return false;
  return true;
}

function adjConjugate(w: VocabWord, form: AdjFormId): { answer: string; distractors: string[] } {
  const kana = w.kana;

  if (w.type === 'adjective-i') {
    const isIi = kana === 'いい' || kana === 'よい';
    const stem = isIi ? 'よ' : kana.slice(0, -1);

    if (form === 'adj-neg') {
      const answer = `${stem}くないです`;
      const candidates = [
        ...(isIi ? ['いくないです', 'いじゃないです'] : []),
        `${kana}くないです`,
        `${kana}じゃありません`,
        `${stem}ないです`,
        `${kana}ないです`,
        `${stem}くなかったです`,
      ];
      return { answer, distractors: uniqueDistractors(answer, candidates) };
    }

    if (form === 'adj-plain-neg') {
      const answer = `${stem}くない`;
      const candidates = [
        ...(isIi ? ['いくない', 'いじゃない'] : []),
        `${kana}くない`,
        `${kana}じゃない`,
        `${stem}ない`,
        `${kana}ない`,
        `${stem}くなかった`,
      ];
      return { answer, distractors: uniqueDistractors(answer, candidates) };
    }

    if (form === 'adj-past') {
      const answer = `${stem}かったです`;
      const candidates = [
        ...(isIi ? ['いかったです'] : []),
        `${kana}かったです`,
        `${kana}でした`,
        `${stem}くないです`,
        `${stem}くなかったです`,
      ];
      return { answer, distractors: uniqueDistractors(answer, candidates) };
    }

    if (form === 'adj-plain-past') {
      const answer = `${stem}かった`;
      const candidates = [
        ...(isIi ? ['いかった'] : []),
        `${kana}かった`,
        `${kana}だった`,
        `${stem}くない`,
        `${stem}くなかった`,
      ];
      return { answer, distractors: uniqueDistractors(answer, candidates) };
    }

    if (form === 'adj-past-neg') {
      const answer = `${stem}くなかったです`;
      const candidates = [
        ...(isIi ? ['いくなかったです'] : []),
        `${kana}くなかったです`,
        `${stem}くないです`,
        `${stem}かったです`,
        `${kana}じゃありませんでした`,
        `${stem}なかったです`,
      ];
      return { answer, distractors: uniqueDistractors(answer, candidates) };
    }

    const answer = `${stem}くなかった`;
    const candidates = [
      ...(isIi ? ['いくなかった'] : []),
      `${kana}くなかった`,
      `${stem}くない`,
      `${stem}かった`,
      `${kana}じゃなかった`,
      `${stem}なかった`,
    ];
    return { answer, distractors: uniqueDistractors(answer, candidates) };
  }

  // Tính từ な (`kana` đã sạch, không kèm `な`)
  switch (form) {
    case 'adj-neg': {
      const answer = `${kana}じゃありません`;
      const candidates = [
        `${kana}くない`,
        `${kana}なじゃありません`,
        `${kana}でした`,
        `${kana}じゃありませんでした`,
        `${kana}くありません`,
      ];
      return { answer, distractors: uniqueDistractors(answer, candidates) };
    }
    case 'adj-past': {
      const answer = `${kana}でした`;
      const candidates = [
        `${kana}かった`,
        `${kana}なでした`,
        `${kana}じゃありません`,
        `${kana}じゃありませんでした`,
      ];
      return { answer, distractors: uniqueDistractors(answer, candidates) };
    }
    case 'adj-past-neg': {
      const answer = `${kana}じゃありませんでした`;
      const candidates = [
        `${kana}くなかった`,
        `${kana}じゃありません`,
        `${kana}でした`,
        `${kana}なじゃありませんでした`,
      ];
      return { answer, distractors: uniqueDistractors(answer, candidates) };
    }
    case 'adj-plain-neg': {
      const answer = `${kana}じゃない`;
      const candidates = [`${kana}くない`, `${kana}なじゃない`, `${kana}だった`, `${kana}じゃなかった`];
      return { answer, distractors: uniqueDistractors(answer, candidates) };
    }
    case 'adj-plain-past': {
      const answer = `${kana}だった`;
      const candidates = [`${kana}かった`, `${kana}なだった`, `${kana}じゃない`, `${kana}じゃなかった`];
      return { answer, distractors: uniqueDistractors(answer, candidates) };
    }
    case 'adj-plain-past-neg': {
      const answer = `${kana}じゃなかった`;
      const candidates = [`${kana}くなかった`, `${kana}じゃない`, `${kana}だった`, `${kana}なじゃなかった`];
      return { answer, distractors: uniqueDistractors(answer, candidates) };
    }
  }
}

function uniqueDistractors(answer: string, candidates: string[]): string[] {
  const seen = new Set<string>([answer]);
  const out: string[] = [];
  for (const c of candidates) {
    if (!c || seen.has(c)) continue;
    seen.add(c);
    out.push(c);
    if (out.length === 3) break;
  }
  return out;
}

/**
 * Chọn động từ cho bài `lessonNumber`: ưu tiên động từ đúng bài, kẹp thêm động từ bất quy tắc
 * trọng tâm ở bài mở khóa thể mới, và bổ sung động từ các bài trước khi bài có ít hơn 6 động từ.
 */
function selectVerbsForLesson(
  lessonNumber: number,
  priorityIds: string[],
  rng: () => number,
): RawVerb[] {
  const picked: RawVerb[] = [];
  const seenIds = new Set<string>();
  const seenMasu = new Set<string>();

  const pushVerb = (v: RawVerb, dedupeMasu = false) => {
    if (seenIds.has(v.id)) return;
    if (dedupeMasu && seenMasu.has(v.masu)) return;
    seenIds.add(v.id);
    seenMasu.add(v.masu);
    picked.push(v);
  };

  for (const v of VERBS) {
    if (v.lesson === lessonNumber) pushVerb(v);
  }

  // Bảo đảm các ngoại lệ cốt lõi đã học trước đó xuất hiện ngay bài giới thiệu thể mới.
  for (const id of priorityIds) {
    const found = VERBS.find((v) => v.id === id && v.lesson <= lessonNumber);
    if (found) pushVerb(found, true);
  }

  if (picked.length < MIN_VERBS_PER_LESSON) {
    const prior = shuffle(
      VERBS.filter((v) => v.lesson < lessonNumber && !seenIds.has(v.id)),
      rng,
    );
    for (const v of prior) {
      if (picked.length >= MIN_VERBS_PER_LESSON) break;
      pushVerb(v, true);
    }
  }

  return picked;
}

function selectAdjsForLesson(
  lessonNumber: number,
  vocabByLesson: Map<number, VocabWord[]>,
  minCount: number,
  rng: () => number,
): { word: VocabWord; lesson: number }[] {
  const picked: { word: VocabWord; lesson: number }[] = [];
  const seenIds = new Set<string>();

  const current = (vocabByLesson.get(lessonNumber) ?? []).filter(isEligibleAdj);
  for (const word of current) {
    if (seenIds.has(word.id)) continue;
    seenIds.add(word.id);
    picked.push({ word, lesson: word.lesson ?? lessonNumber });
  }

  if (picked.length < minCount) {
    const prior: { word: VocabWord; lesson: number }[] = [];
    for (const [l, words] of vocabByLesson.entries()) {
      if (l >= lessonNumber) continue;
      for (const word of words) {
        if (isEligibleAdj(word) && !seenIds.has(word.id)) {
          prior.push({ word, lesson: word.lesson ?? l });
        }
      }
    }
    for (const entry of shuffle(prior, rng)) {
      if (picked.length >= minCount) break;
      seenIds.add(entry.word.id);
      picked.push(entry);
    }
  }

  return picked;
}

function makeVerbSpec(v: RawVerb, form: VerbFormId): ConjugationSpec {
  const answer = verbAnswer(v, form);
  return {
    itemKey: v.id,
    formId: form,
    formLabel: VERB_FORM_LABEL[form],
    baseDisplay: cleanDisplayWord(v.verb),
    baseReading: v.masu,
    groupLabel: VERB_GROUP_LABEL[v.group],
    meaningVi: v.meaning.vi,
    sourceLesson: v.lesson,
    answer,
    distractors: verbDistractors(v, form, answer),
  };
}

function makeAdjSpec(w: VocabWord, sourceLesson: number, form: AdjFormId): ConjugationSpec {
  const { answer, distractors } = adjConjugate(w, form);
  const isI = w.type === 'adjective-i';
  return {
    itemKey: `adj-${w.id}`,
    formId: form,
    formLabel: isI ? ADJ_I_FORM_LABEL[form] : ADJ_NA_FORM_LABEL[form],
    baseDisplay: cleanDisplayWord(w.word),
    baseReading: w.kana,
    groupLabel: isI ? 'Tính từ い' : 'Tính từ な',
    meaningVi: w.meaning.vi,
    sourceLesson,
    answer,
    distractors,
  };
}

/**
 * Bài N4 dạy một thể mới: thể cần luyện, động từ quen thuộc kẹp thêm (đủ ba nhóm và 来ます / します),
 * và những động từ của bài không ai dùng ở thể đó (始まれ, 焼けられる, kính ngữ chồng kính ngữ).
 */
const N4_DRILLS: Record<number, { forms: VerbFormId[]; priority?: string[]; skip?: string[] }> = {
  29: { forms: ['te'] },
  30: { forms: ['te'] },
  31: { forms: ['volitional'], priority: ['g1-09', 'g1-68', 'g3-04', 'g3-11'] },
  33: { forms: ['imperative', 'prohibitive'], priority: ['g1-09', 'g3-04', 'g3-11'], skip: ['はじまります', 'あります', 'おきます'] },
  35: { forms: ['ba'], priority: ['g1-28', 'g2-27', 'g3-04', 'g3-11'] },
  37: { forms: ['passive'], priority: ['g1-83', 'g3-04', 'g3-11'], skip: ['やけます', 'ねむります'] },
  39: { forms: ['te'] },
  41: { forms: ['te'] },
  48: { forms: ['causative'], priority: ['g1-09', 'g1-74', 'g2-27', 'g3-04', 'g3-11'] },
  49: {
    forms: ['sonkei'],
    priority: ['g1-28', 'g1-26', 'g2-10', 'g3-04'],
    skip: ['いらっしゃいます', 'めしあがります', 'おっしゃいます', 'なさいます', 'ごらんになります', 'だします'],
  },
};

/** お〜します chỉ hợp với việc làm cho người nghe, nên bài 50 dùng danh sách riêng thay vì động từ khiêm nhường của bài. */
const KENJOU_VERBS = ['もちます', 'おくります', 'てつだいます', 'かします', 'みせます', 'まちます', 'よびます', 'つたえます', 'しらせます', 'とどけます'];

function specsForLesson(
  lessonNumber: number,
  vocabByLesson: Map<number, VocabWord[]>,
  rng: () => number,
): { specs: ConjugationSpec[]; bothModes: boolean } {
  // Bài 1–3: chưa học chia động từ / tính từ.
  if (lessonNumber < 4) return { specs: [], bothModes: false };

  // Bài 4–7: Động từ lịch sự ません / ました / ませんでした.
  if (lessonNumber <= 7) {
    const verbs = selectVerbsForLesson(lessonNumber, [], rng);
    const forms: VerbFormId[] = ['masen', 'mashita', 'masendeshita'];
    const specs = verbs.flatMap((v) => forms.map((f) => makeVerbSpec(v, f)));
    return { specs, bothModes: false };
  }

  // Bài 8–11: Tính từ い/な phủ định + động từ ません/ました/ませんでした.
  if (lessonNumber <= 11) {
    const adjs = selectAdjsForLesson(lessonNumber, vocabByLesson, 3, rng);
    const verbs = selectVerbsForLesson(lessonNumber, [], rng);
    const verbForms: VerbFormId[] = ['masen', 'mashita', 'masendeshita'];
    const specs: ConjugationSpec[] = [
      ...adjs.map(({ word, lesson }) => makeAdjSpec(word, lesson, 'adj-neg')),
      ...verbs.map((v, idx) => makeVerbSpec(v, verbForms[idx % verbForms.length]!)),
    ];
    return { specs, bothModes: specs.length < 10 };
  }

  // Bài 12: Tính từ い/な quá khứ & quá khứ phủ định.
  if (lessonNumber === 12) {
    const adjs = selectAdjsForLesson(lessonNumber, vocabByLesson, 6, rng);
    const specs = adjs.flatMap(({ word, lesson }) => [
      makeAdjSpec(word, lesson, 'adj-past'),
      makeAdjSpec(word, lesson, 'adj-past-neg'),
    ]);
    return { specs, bothModes: specs.length < 10 };
  }

  // Bài 13: Thể 〜たい / 〜たくない + ôn quá khứ.
  if (lessonNumber === 13) {
    const verbs = selectVerbsForLesson(lessonNumber, [], rng);
    const adjs = selectAdjsForLesson(lessonNumber, vocabByLesson, 0, rng);
    const specs: ConjugationSpec[] = [
      ...verbs.flatMap((v, idx) => [
        makeVerbSpec(v, 'tai'),
        makeVerbSpec(v, 'takunai'),
        makeVerbSpec(v, idx % 2 === 0 ? 'mashita' : 'masendeshita'),
      ]),
      ...adjs.map(({ word, lesson }) => makeAdjSpec(word, lesson, 'adj-past')),
    ];
    return { specs, bothModes: false };
  }

  // Bài 14–16: Thể て (bài 14 luôn kèm ngoại lệ 行きます / 来ます / します).
  if (lessonNumber <= 16) {
    const priority = lessonNumber === 14 ? ['g1-09', 'g3-04', 'g3-11'] : [];
    const verbs = selectVerbsForLesson(lessonNumber, priority, rng);
    return { specs: verbs.map((v) => makeVerbSpec(v, 'te')), bothModes: true };
  }

  // Bài 17: Thể ない (luôn kèm ngoại lệ 来ます / します / あります).
  if (lessonNumber === 17) {
    const verbs = selectVerbsForLesson(lessonNumber, ['g3-04', 'g3-11', 'g1-04'], rng);
    return { specs: verbs.map((v) => makeVerbSpec(v, 'nai')), bothModes: true };
  }

  // Bài 18: Thể từ điển 辞書形 (luôn kèm ngoại lệ 来ます / します).
  if (lessonNumber === 18) {
    const verbs = selectVerbsForLesson(lessonNumber, ['g3-04', 'g3-11'], rng);
    return { specs: verbs.map((v) => makeVerbSpec(v, 'dictionary')), bothModes: true };
  }

  // Bài 19: Thể た (luôn kèm ngoại lệ 行きます / 来ます / します).
  if (lessonNumber === 19) {
    const verbs = selectVerbsForLesson(lessonNumber, ['g1-09', 'g3-04', 'g3-11'], rng);
    return { specs: verbs.map((v) => makeVerbSpec(v, 'ta')), bothModes: true };
  }

  // Bài 27: Thể khả năng, luôn kèm ngoại lệ 来ます / します và vài động từ quen thuộc của mỗi nhóm.
  if (lessonNumber === 27) {
    const verbs = selectVerbsForLesson(lessonNumber, ['g3-04', 'g3-11', 'g1-83', 'g2-27'], rng);
    return { specs: verbs.filter((v) => !NO_POTENTIAL.has(v.masu)).map((v) => makeVerbSpec(v, 'potential')), bothModes: true };
  }

  // Bài 28: ながら nối vào thể ます bỏ ます. Bỏ 売れます vì không ai vừa "bán chạy" vừa làm việc khác.
  if (lessonNumber === 28) {
    const verbs = selectVerbsForLesson(lessonNumber, [], rng).filter((v) => v.masu !== 'うれます');
    return { specs: verbs.map((v) => makeVerbSpec(v, 'nagara')), bothModes: true };
  }

  const drill = N4_DRILLS[lessonNumber];
  if (drill) {
    const verbs = selectVerbsForLesson(lessonNumber, drill.priority ?? [], rng)
      .filter((v) => v.lesson !== lessonNumber || !drill.skip?.includes(v.masu));
    // Đảo thứ tự thể ở động từ lẻ, vì trắc nghiệm và điền xen kẽ theo vị trí: không đảo thì mỗi thể chỉ gặp một dạng câu hỏi.
    const specs = verbs.flatMap((v, i) => (i % 2 ? [...drill.forms].reverse() : drill.forms).map((f) => makeVerbSpec(v, f)));
    return { specs, bothModes: drill.forms.length === 1 };
  }

  if (lessonNumber === 50) {
    const verbs = KENJOU_VERBS.map((masu) => VERBS.find((v) => v.masu === masu)!);
    return { specs: verbs.map((v) => makeVerbSpec(v, 'kenjou')), bothModes: true };
  }

  // Bài 20–26 và các bài N4 không dạy thể mới: Thể thông thường 普通形 (trộn dictionary, nai, ta, nakatta + tính từ trong bài).
  const verbs = selectVerbsForLesson(lessonNumber, [], rng);
  const plainForms: VerbFormId[] = ['dictionary', 'nai', 'ta', 'nakatta'];
  const adjs = selectAdjsForLesson(lessonNumber, vocabByLesson, 0, rng);
  const adjPlainForms: AdjFormId[] = ['adj-plain-neg', 'adj-plain-past', 'adj-plain-past-neg'];
  const specs: ConjugationSpec[] = [
    ...verbs.flatMap((v) => plainForms.map((f) => makeVerbSpec(v, f))),
    ...adjs.flatMap(({ word, lesson }) => adjPlainForms.map((f) => makeAdjSpec(word, lesson, f))),
  ];
  return { specs, bothModes: false };
}

function buildQuestion(
  lessonNumber: number,
  spec: ConjugationSpec,
  mode: 'mc' | 'cloze',
  rng: () => number,
): QuestionItem {
  const meta: ConjugationMeta = {
    formLabel: spec.formLabel,
    baseReading: spec.baseReading,
    groupLabel: spec.groupLabel,
  };

  const base: QuestionItem = {
    id: `conj-l${pad2(lessonNumber)}-${spec.itemKey}-${spec.formId}-${mode}`,
    type: mode,
    lesson: lessonNumber,
    auxiliaryLessons: [spec.sourceLesson],
    targetId: `grammar-${pad2(lessonNumber)}-01`,
    prompt: spec.baseDisplay,
    context: spec.groupLabel.startsWith('Tính từ') ? 'Chia tính từ sang thể sau' : 'Chia động từ sang thể sau',
    answer: spec.answer,
    explanationJp: `${spec.baseDisplay} → ${spec.answer}`,
    explanationVi: `${spec.meaningVi} · ${spec.formLabel}`,
    conjugationMeta: meta,
  };

  if (mode === 'mc') {
    return {
      ...base,
      options: shuffle([spec.answer, ...spec.distractors], rng),
    };
  }

  return {
    ...base,
    acceptedVariants: [spec.answer],
  };
}

function lessonSeededRng(lessonNumber: number): () => number {
  let state = (lessonNumber * 2654435761 + 1013904223) >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export function conjugationQuestions(
  lessons: Lesson[],
  vocabByLesson: Map<number, VocabWord[]>,
  rng?: () => number,
): QuestionItem[] {
  const questions: QuestionItem[] = [];

  for (const lesson of lessons) {
    const lessonRng = rng ?? lessonSeededRng(lesson.number);
    const { specs, bothModes } = specsForLesson(lesson.number, vocabByLesson, lessonRng);
    if (specs.length === 0) continue;

    if (bothModes) {
      for (const spec of specs) {
        questions.push(buildQuestion(lesson.number, spec, 'mc', lessonRng));
        questions.push(buildQuestion(lesson.number, spec, 'cloze', lessonRng));
      }
    } else {
      specs.forEach((spec, idx) => {
        const mode: 'mc' | 'cloze' = idx % 2 === 0 ? 'mc' : 'cloze';
        questions.push(buildQuestion(lesson.number, spec, mode, lessonRng));
      });
    }
  }

  return questions;
}

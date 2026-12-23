import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitMixedText } from './grammar.ts';
import { stripFurigana } from './japanese.ts';
import { LAST_N5_LESSON } from './lesson-range.ts';
import { AVAILABLE_LESSONS, loadLesson, loadVocab } from './lessons.ts';
import { ALLOWED, FORM_LESSON, buildScope, outOfScope, verbForms, wordsUpTo } from './scope-check.test-helpers.ts';
import type { GrammarPoint } from '../types/index.ts';

/** Tên riêng và ký hiệu trong ví dụ ngữ pháp N5: không phải từ phải học, vài tên đã gắn với tranh minh họa. */
const N5_NAMES = [
  'マイク', 'ミラー', 'サントス', 'グプタ', 'IMC', '山田', '木村', 'ワット', '佐藤',
  '東京', '京都', '大阪', '奈良', '神戸', '梅田', '北海道', '千葉', 'ディズニーランド', '富士山', 'ペキン', 'イタリア',
  'I', 'II', 'III',
];
/**
 * Từ N5 hợp lệ mà bộ tách từ không nhận ra: từ đã học đứng ở dạng khác (泳ぎに, 遊びに, お名前), cách đọc giờ,
 * từ kuromoji gộp sai (何で, 時に) và câu chào dùng làm lời trích.
 */
const N5_WORDS = [
  { from: 4, words: ['時に', 'よじ', 'しちじ', 'くじ', 'ごふん', 'じゅっぷん', '何で'] },
  { from: 7, words: ['Gracias', 'flower'] },
  { from: 13, words: ['泳ぎ', '遊び', '買い物', 'のど', '渇き', '名前', '注文'] },
  { from: 20, words: ['ない', 'おやすみなさい'] },
  { from: 21, words: ['気', 'そろそろ'] },
];
/** Từ học nguyên cụm nên không tính thể động từ bên trong: 歩いて (bài 5), な trong ひらがな. */
const N5_PHRASES = ['歩いて', 'ひらがな'];

/** Từ trừu tượng người học đọc không ra ý. Thay bằng: khi nào dùng, nói thế nào. */
const ABSTRACT = ['ngầm', 'sắc thái', 'hàm ý', 'ngữ khí', 'biểu thị', 'chủ đề', 'đối tượng', 'mệnh đề', 'có thể hiểu là'];

/** Lỗi trong lời giải thích của một điểm ngữ pháp; rỗng là đạt. */
function guideProblems({ title, explanation, guide }: Pick<GrammarPoint, 'title' | 'explanation' | 'guide'>): string[] {
  if (!guide) return ['thiếu guide'];
  const problems: string[] = [];
  const meaning = explanation.vi;
  if (meaning.length > 110) problems.push(`ý nghĩa dài ${meaning.length} ký tự, tối đa 110`);
  if (guide.usage.length < 3 || guide.usage.length > 5) problems.push(`cần 3–5 ý cách dùng, đang có ${guide.usage.length}`);
  if (!guide.usage.some((u) => u.example)) problems.push('cách dùng chưa có ví dụ nào');
  for (const { text } of guide.usage) {
    if (text.length > 120) problems.push(`ý dài ${text.length} ký tự, tối đa 120: ${text}`);
    if (/(Đúng|Sai):/u.test(text)) problems.push(`cặp đúng/sai phải để ở compare: ${text}`);
    // Cụm ngắn như の？ là đang nói về mẫu, không phải cả câu.
    if (/[ぁ-んァ-ヶ一-鿿[\]]{4,}[。？]/u.test(text)) problems.push(`câu tiếng Nhật phải để ở example: ${text}`);
  }
  for (const text of [title.vi, meaning, ...guide.usage.map((u) => u.text)]) {
    for (const word of ABSTRACT) if (text.toLowerCase().includes(word)) problems.push(`từ khó hiểu "${word}": ${text}`);
  }
  if (guide.table && guide.table.headers.length !== 2) problems.push('bảng phải có 2 cột để vừa điện thoại');
  return problems;
}

test('guideProblems bắt các lỗi giải thích đã từng gặp', () => {
  const ok = { text: 'Cứ dịch は là "… thì" cho dễ hiểu.', example: { jp: 'カラオケは 好[す]きじゃないです。', vi: 'Karaoke thì tôi không thích.' } };
  const point = (usage: { text: string; example?: { jp: string; vi: string } }[], vi = 'Dùng khi muốn giải thích lý do.') => ({
    title: { en: '', vi: 'Mẫu' }, explanation: { en: '', vi }, guide: { formulas: ['N *は*'], usage },
  });
  assert.deepEqual(guideProblems(point([ok, ok, ok])), []);
  const bad = (text: string) => guideProblems(point([ok, ok, { text }])).join('\n');
  assert.match(bad('Có khi は ngầm so với thứ khác.'), /ngầm/u);
  assert.match(bad('Đúng: 遅[おく]れるんです. Sai: 遅[おく]れますんです.'), /compare/u);
  assert.match(bad('Nói thế này: カラオケは 好[す]きじゃないです。 là được.'), /example/u);
  assert.match(guideProblems(point([ok, ok, ok], 'a'.repeat(111))).join(), /tối đa 110/u);
  assert.match(guideProblems(point([ok])).join(), /3–5 ý/u);
});

test('lời giải thích ngữ pháp ngắn, chia phần, không dùng từ khó hiểu', async () => {
  for (const n of AVAILABLE_LESSONS) {
    for (const point of (await loadLesson(n)).grammar) assert.deepEqual(guideProblems(point), [], `bài ${n} ${point.id}`);
  }
});

test('mỗi điểm ngữ pháp có ít nhất 3 ví dụ; bài N4 còn phải xuất hiện trong hội thoại', async () => {
  for (const n of AVAILABLE_LESSONS) {
    const { grammar, dialogues = [] } = await loadLesson(n);
    const spoken = new Set(dialogues.flatMap((d) => d.lines.flatMap((l) => l.grammarIds ?? [])));
    for (const { id, examples } of grammar) {
      assert.ok(examples.length >= 3, `bài ${n} ${id}: cần ít nhất 3 ví dụ`);
      if (n > LAST_N5_LESSON) assert.ok(spoken.has(id), `bài ${n} ${id}: chưa có trong hội thoại nào`);
    }
  }
});

test('câu ví dụ ngữ pháp (mọi bài) và từ vựng (N4) chỉ dùng từ và thể động từ đã học', async () => {
  const problems: string[] = [];
  for (const n of AVAILABLE_LESSONS) {
    const allowed = ALLOWED.filter((a) => a.from <= n).map((a) => a.token);
    if (n <= LAST_N5_LESSON) allowed.push(...N5_NAMES, ...N5_WORDS.filter((w) => w.from <= n).flatMap((w) => w.words));
    const scope = buildScope(await wordsUpTo(n), allowed, n);
    if (n <= LAST_N5_LESSON) scope.phrases.push(...N5_PHRASES);
    const check = (jp: string, at: string) => {
      const text = stripFurigana(jp.replaceAll('*', '')).replace(/[ 　[\]]/gu, '');
      const outside = outOfScope(text, scope);
      if (outside.length) problems.push(`bài ${n} ${at}: "${text}" có từ chưa học: ${outside.join(', ')}`);
      for (const { form, surface } of verbForms(text, scope.phrases)) {
        if (FORM_LESSON[form] > n) problems.push(`bài ${n} ${at}: "${text}" dùng thể ${form} (${surface}), học từ bài ${FORM_LESSON[form]}`);
      }
    };
    for (const { id, examples, guide } of (await loadLesson(n)).grammar) {
      for (const { jp } of examples) check(jp, id);
      for (const { example, compare } of guide?.usage ?? []) {
        if (example) check(example.jp, `${id} cách dùng`);
        if (compare) check(compare.right, `${id} câu đúng`);
      }
      for (const cell of guide?.table?.groups.flatMap((g) => g.rows.flat()) ?? []) {
        // Ô bảng trộn chữ Việt với chữ Nhật; ghép các cụm Nhật lại để câu không bị cắt vụn.
        check(splitMixedText(cell).filter((p) => p.japanese).map((p) => p.text).join(''), `${id} bảng`);
      }
    }
    if (n > LAST_N5_LESSON) for (const word of await loadVocab(n)) if (word.example) check(word.example.jp, `từ ${word.id}`);
  }
  assert.deepEqual(problems, []);
});

test('thể khả năng chỉ được dùng từ bài 27', async () => {
  const flagged = async (n: number, text: string) => {
    const scope = buildScope(await wordsUpTo(n), [], n);
    return outOfScope(text, scope).length > 0 || verbForms(text, scope.phrases).some((f) => FORM_LESSON[f.form] > n);
  };
  for (const text of ['漢字が読めます。', '漢字が覚えられます。']) {
    assert.equal(await flagged(26, text), true, text);
    assert.equal(await flagged(27, text), false, text);
  }
});

/** Từ ghép thật sự có nhiều cách đọc; mỗi cách ở đây đều đã được dạy. */
const KNOWN_READINGS: Record<string, string[]> = {
  会社: ['かいしゃ', 'がいしゃ'],
  時計: ['とけい', 'どけい'],
  十分: ['じゅっぷん', 'じゅうぶん'],
  一日: ['いちにち', 'ついたち'],
  五十: ['ごじゅう', 'ごじゅっ'],
};

test('furigana của từ ghép chữ Hán đọc thống nhất ở mọi bài', async () => {
  const readings = new Map<string, Map<string, number>>();
  const collect = (value: unknown, n: number): void => {
    if (typeof value === 'string') {
      for (const [, base, reading] of value.matchAll(/([一-鿿々〇]{2,})\[([ぁ-ん]+)\]/gu)) {
        const seen = readings.get(base!) ?? new Map<string, number>();
        if (!seen.has(reading!)) seen.set(reading!, n);
        readings.set(base!, seen);
      }
    } else if (value && typeof value === 'object') for (const item of Object.values(value)) collect(item, n);
  };
  for (const n of AVAILABLE_LESSONS) collect([await loadLesson(n), await loadVocab(n)], n);
  const problems = [...readings]
    .filter(([base, seen]) => seen.size > 1 && ![...seen.keys()].every((r) => KNOWN_READINGS[base]?.includes(r)))
    .map(([base, seen]) => `${base}: ${[...seen].map(([r, n]) => `${r} (bài ${n})`).join(', ')}`);
  assert.deepEqual(problems, []);
  // Dạng biến âm chỉ đứng sau từ khác, không đứng đầu cụm.
  for (const n of AVAILABLE_LESSONS) {
    const text = JSON.stringify([await loadLesson(n), await loadVocab(n)]);
    assert.doesNotMatch(text, /[雨雪]\[[^\]]+\][^。]{0,12}降\[お\]/u, `bài ${n}: mưa, tuyết 降る đọc là ふ`);
    assert.doesNotMatch(text, /(?:^|[ 、。「"*|])会社\[がいしゃ\]/u, `bài ${n}: 会社 đứng riêng đọc là かいしゃ`);
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AVAILABLE_LESSONS, loadLessons, loadVocabMap } from './lessons.ts';
import { answerText } from './practice.ts';
import { generateQuestions, PARTICLE_ROMAJI } from './questions.ts';
import { checkConjugationGroup } from './conjugation.ts';
import { findPairNote, mistakeSource, selectMixUpQuestions, sentenceKey, summarizeMixUps } from './mix-ups.ts';
import type { AnswerHistoryEntry } from './weak-points.ts';
import type { QuestionItem } from '../types/index.ts';

const lessons = await loadLessons([...AVAILABLE_LESSONS]);
const pool = generateQuestions(lessons, await loadVocabMap([...AVAILABLE_LESSONS]));
const cloze = pool.filter((q) => q.id.startsWith('cloze-'));

let position = 0;
/** Một dòng lịch sử như app ghi: mỗi `day` là một ngày của tháng 12, thứ tự gọi là thứ tự làm. */
function entry(q: QuestionItem, userAnswer: string | undefined, isCorrect: boolean, day = 1, extra: Partial<AnswerHistoryEntry> = {}): AnswerHistoryEntry {
  const date = `2026-12-${String(day).padStart(2, '0')}`;
  position++;
  return {
    id: `s:${position}`, sessionId: 's', position, targetId: q.targetId, targetType: 'particle', lesson: q.lesson,
    occurredAt: `${date}T05:00:00.000Z`, day: date, isCorrect, usedHint: false, questionId: q.id,
    prompt: q.prompt, answer: answerText(q.answer), userAnswer, ...extra,
  };
}
const right = (q: QuestionItem, day = 1, extra: Partial<AnswerHistoryEntry> = {}) => entry(q, answerText(q.answer), true, day, extra);
/** `count` câu khác nhau có đáp án `answer` và ô chọn chứa `other`. */
function clozeWith(answer: string, other: string, count: number): QuestionItem[] {
  const found = new Map(cloze.filter((q) => q.answer === answer && q.particleBank!.includes(other)).map((q) => [sentenceKey(q), q]));
  return [...found.values()].slice(0, count);
}
const wrong = (q: QuestionItem, userAnswer: string, day = 1) => entry(q, userAnswer, false, day);
/** Mã câu thể て của động từ; kho không hỏi thể て với mọi động từ nên mượn mã của thể khác. */
const teId = (masu: string): string =>
  pool.find((q) => q.id.startsWith('conj-') && q.conjugationMeta!.baseReading === masu)!.id.replace(/-[a-z]+-(mc|cloze)$/, '-te-$1');

test('mọi ô chọn sai của mọi câu điền trợ từ đều ra đúng cặp và đúng chiều', () => {
  const groups = new Map<string, AnswerHistoryEntry[]>();
  for (const q of cloze) {
    for (const choice of q.particleBank!) {
      if (q.acceptedVariants!.includes(choice)) continue;
      const key = `${q.answer} ${choice}`;
      groups.set(key, [...(groups.get(key) ?? []), wrong(q, choice)]);
    }
  }
  let checked = 0;
  const order = Object.keys(PARTICLE_ROMAJI);
  for (const [key, entries] of groups) {
    const [answer, choice] = key.split(' ') as [string, string];
    for (let start = 0; start < entries.length; start += 20) {
      // Cửa sổ là 20 lượt: lùi đoạn cuối lại để đoạn nào cũng đủ ngưỡng.
      const chunk = entries.slice(Math.max(0, Math.min(start, entries.length - 20))).slice(0, 20);
      if (chunk.length < 3 || new Set(chunk.map(sentenceKey)).size < 2) continue;
      const pairs = summarizeMixUps(chunk);
      assert.equal(pairs.length, 1, key);
      assert.deepEqual([...pairs[0]!.labels].sort(), [answer, choice].sort());
      assert.deepEqual(pairs[0]!.labels, [...pairs[0]!.labels].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
      assert.equal(pairs[0]!.mistakes.length, chunk.length, key);
      assert.ok(pairs[0]!.mistakes.every((m) => pairs[0]!.labels[m.side] === answer), key);
      checked += chunk.length;
    }
  }
  assert.ok(checked > 3000, `chỉ kiểm được ${checked} lựa chọn`);
});

test('trợ từ cũng đúng mà lịch sử cũ chấm sai thì không bị đếm', () => {
  const old = cloze.flatMap((q) => q.acceptedVariants!.filter((p) => p !== q.answer).map((p) => wrong(q, p)));
  assert.ok(old.length > 50);
  assert.deepEqual(summarizeMixUps(old), []);
});

test('gõ romaji được tính; わ, "Chưa biết" và lượt thiếu câu trả lời thì không', () => {
  const de = clozeWith('で', 'に', 3);
  const typed = summarizeMixUps(de.map((q) => wrong(q, 'ni')));
  assert.deepEqual(typed.map((p) => p.id), ['ni-de']);
  const mo = clozeWith('も', 'は', 3);
  for (const answer of ['wa', '', undefined]) assert.deepEqual(summarizeMixUps(mo.map((q) => entry(q, answer, false))), []);
  assert.deepEqual(summarizeMixUps(mo.map((q) => wrong(q, 'ha'))).map((p) => p.id), ['wa-mo']);
});

test('câu kiểu sách: ô trợ từ đứng một mình thì tính, hai ô cùng trợ từ hoặc đề đã đổi thì bỏ', () => {
  const drills = pool.filter((q) => q.id.startsWith('drill-') && (q.targetId.startsWith('particle-') || q.blanks));
  const particle = (text: string) => PARTICLE_ROMAJI[text] !== undefined;
  const single = drills.filter((q) => !q.blanks && q.targetId === 'particle-ni' && q.options!.includes('で') && !q.answer.includes('で'));
  const singles = summarizeMixUps(single.slice(0, 5).map((q) => wrong(q, 'で')));
  assert.deepEqual(singles.map((p) => [p.id, p.mistakes.length]), [['ni-de', 5]]);
  assert.deepEqual(summarizeMixUps(single.slice(0, 5).map((q) => entry(q, 'で', false, 1, { prompt: `${q.prompt}。` }))), []);

  const multi = drills.filter((q) => q.blanks);
  let alone = 0;
  const shared: AnswerHistoryEntry[] = [];
  for (const q of multi) {
    for (const blank of q.blanks!.filter((b) => particle(b.answer))) {
      const choice = blank.choices.find((c) => particle(c) && c !== blank.answer && !blank.accept?.includes(c));
      if (!choice) continue;
      const row = entry(q, choice, false, 1, { targetId: blank.targetId });
      if (q.blanks!.filter((b) => b.targetId === blank.targetId).length > 1) {
        shared.push(row);
        continue;
      }
      const others = clozeWith(blank.answer, choice, 2);
      if (others.length < 2) continue;
      assert.equal(summarizeMixUps([row, ...others.map((o) => wrong(o, choice))])[0]?.mistakes.length, 3, `${q.id} ${blank.answer} ${choice}`);
      alone++;
    }
  }
  assert.ok(alone > 20, `chỉ ${alone} ô`);
  assert.ok(shared.length > 0);
  assert.deepEqual(summarizeMixUps(shared), []);
});

test('chia sai nhóm động từ: chỉ kết luận khi đúng là dạng của nhóm kia', () => {
  const write = (given: string) => checkConjugationGroup(teId('かきます'), 'かいて', given);
  assert.deepEqual(write('かきて'), { kind: 'verb', side: 0, mixedUp: true });
  assert.deepEqual(write('kakite'), { kind: 'verb', side: 0, mixedUp: true });
  assert.deepEqual(write('かいて'), { kind: 'verb', side: 0, mixedUp: false });
  assert.equal(write('かいで'), null);
  assert.deepEqual(checkConjugationGroup(teId('たべます'), 'たべて', 'たべって'), { kind: 'verb', side: 1, mixedUp: true });
  assert.equal(checkConjugationGroup(teId('かきます'), 'よんで', 'かきて'), null);
  assert.equal(checkConjugationGroup('conj-l14-khong-co-te-mc', 'いって', 'いきて'), null);
  for (const q of pool.filter((p) => p.id.startsWith('conj-'))) {
    assert.notEqual(checkConjugationGroup(q.id, answerText(q.answer), answerText(q.answer))?.mixedUp, true, q.id);
  }
  // Đuôi し: はなして vừa là đáp án vừa là はなし + て, nên không bao giờ là lỗi hay bằng chứng.
  assert.equal(checkConjugationGroup(teId('はなします'), 'はなして', 'はなして'), null);
});

test('chia nhầm loại tính từ い và な', () => {
  const check = (answer: string, given: string) => checkConjugationGroup('conj-l08-adj-x-adj-neg-mc', answer, given);
  assert.deepEqual(check('たかくないです', 'たかいじゃありません'), { kind: 'adjective', side: 0, mixedUp: true });
  assert.deepEqual(check('よくないです', 'いいじゃありません'), { kind: 'adjective', side: 0, mixedUp: true });
  assert.deepEqual(check('ハンサムじゃありません', 'ハンサムくない'), { kind: 'adjective', side: 1, mixedUp: true });
  assert.deepEqual(check('きれいじゃなかった', 'きれくなかった'), { kind: 'adjective', side: 1, mixedUp: true });
  assert.equal(check('たかくないです', 'たかくなかったです'), null);
  assert.equal(check('しずかじゃありません', 'しずかなじゃありません'), null);
  const sides = pool.filter((q) => /^conj-l\d+-adj-/.test(q.id)).map((q) => [checkConjugationGroup(q.id, String(q.answer), String(q.answer))?.side, q.conjugationMeta!.groupLabel]);
  assert.ok(sides.length > 50);
  for (const [side, label] of sides) assert.equal(side, label === 'Tính từ い' ? 0 : 1);
});

test('ngưỡng: 3 lần ở ít nhất 2 câu trong 20 lượt liên quan liên tiếp', () => {
  const [a, b, c] = clozeWith('に', 'で', 3) as [QuestionItem, QuestionItem, QuestionItem];
  assert.deepEqual(summarizeMixUps([wrong(a, 'で'), wrong(b, 'で')]), []);
  assert.deepEqual(summarizeMixUps([wrong(a, 'で'), wrong(a, 'で'), wrong(a, 'で')]), []);
  const three = [wrong(a, 'で'), wrong(a, 'で'), wrong(b, 'で')];
  const [pair] = summarizeMixUps(three);
  assert.equal(pair!.id, 'ni-de');
  assert.equal(pair!.improved, false);
  assert.deepEqual(pair!.mistakes.map((m) => m.entry.id), three.map((e) => e.id).reverse());
  const later = (n: number) => Array.from({ length: n }, () => right(c));
  assert.equal(summarizeMixUps([wrong(a, 'で'), wrong(b, 'で'), ...later(17), wrong(a, 'で')]).length, 1);
  assert.equal(summarizeMixUps([wrong(a, 'で'), wrong(b, 'で'), ...later(18), wrong(a, 'で')]).length, 0);
  // Lượt đúng ở câu không liên quan tới cặp thì không tính vào 20 lượt.
  const unrelated = clozeWith('も', 'は', 1)[0]!;
  const others = Array.from({ length: 30 }, () => right(unrelated));
  assert.equal(summarizeMixUps([wrong(a, 'で'), wrong(b, 'で'), ...others, wrong(a, 'で')]).length, 1);
});

test('khá lên: bên từng sai phải đúng trên 2 ngày, không gợi ý; nhầm lại thì quay về', () => {
  const [ni1, ni2] = clozeWith('に', 'で', 2) as [QuestionItem, QuestionItem];
  const [de1, de2] = clozeWith('で', 'に', 2) as [QuestionItem, QuestionItem];
  const improved = (...rest: AnswerHistoryEntry[]) => summarizeMixUps([wrong(ni1, 'で'), wrong(ni2, 'で'), wrong(ni1, 'で'), ...rest])[0]!.improved;
  assert.equal(improved(right(ni1, 2), right(ni2, 2)), false);
  assert.equal(improved(right(de1, 2), right(de2, 3)), false);
  assert.equal(improved(right(ni1, 2), right(ni2, 3, { usedHint: true })), false);
  assert.equal(improved(right(ni1, 2), right(ni2, 3)), true);
  assert.equal(improved(right(ni1, 2), right(ni2, 3), wrong(ni1, 'で', 4)), false);
  // Sai cả hai bên thì cả hai bên phải đúng lại.
  assert.equal(improved(wrong(de1, 'に'), right(ni1, 2), right(ni2, 3)), false);
  assert.equal(improved(wrong(de1, 'に'), right(ni1, 2), right(de1, 2), right(ni2, 3), right(de2, 3)), true);
});

test('luyện đúng hết không làm cặp biến mất: hai ngày thì đã cải thiện, một ngày thì vẫn cần luyện', () => {
  const ni = clozeWith('に', 'で', 5);
  const de = clozeWith('で', 'に', 5);
  const session = (day: number) => [...ni, ...de].map((q) => right(q, day));
  for (const count of [3, 5, 8]) {
    const mistakes = Array.from({ length: count }, (_, i) => i % 2 ? wrong(de[i % 5]!, 'に') : wrong(ni[i % 5]!, 'で'));
    const state = (...rest: AnswerHistoryEntry[]) => summarizeMixUps([...mistakes, ...rest]).map((p) => [p.id, p.improved, p.mistakes.length]);
    assert.deepEqual(state(...session(2)), [['ni-de', false, count]]);
    assert.deepEqual(state(...session(2), ...session(2), ...session(2)), [['ni-de', false, count]]);
    assert.deepEqual(state(...session(2), ...session(3)), [['ni-de', true, count]]);
    assert.deepEqual(state(...session(2), ...session(3), ...session(4), ...session(5)), [['ni-de', true, count]]);
    // Nhầm lại một lần sau rất nhiều lượt đúng vẫn quay về Cần luyện, không biến mất.
    assert.deepEqual(state(...session(2), ...session(3), ...session(4), wrong(ni[0]!, 'で', 5)), [['ni-de', false, count + 1]]);
    assert.deepEqual(state(...session(2), ...session(2), ...session(2), wrong(ni[0]!, 'で', 3)), [['ni-de', false, count + 1]]);
  }
});

test('canPractice nói đúng kho: cặp có nút luyện thì học hết bài là đủ hai bên, cặp còn lại thì không', () => {
  const particles = Object.keys(PARTICLE_ROMAJI);
  let checked = 0;
  for (const answer of particles) {
    for (const other of particles) {
      const [mine, theirs] = [clozeWith(answer, other, 3), clozeWith(other, answer, 3)];
      if (answer === other || mine.length < 3) continue;
      const [pair] = summarizeMixUps(mine.map((q) => wrong(q, other)));
      assert.equal(pair!.canPractice, theirs.length >= 3, pair!.id);
      checked++;
    }
  }
  assert.ok(checked > 30);
});

test('dữ liệu thiếu trường hoặc hỏng bị bỏ qua, không ném lỗi', () => {
  const [a, b] = clozeWith('に', 'で', 2) as [QuestionItem, QuestionItem];
  const good = [wrong(a, 'で'), wrong(b, 'で'), wrong(b, 'で')];
  const broken = [null, {}, { ...good[0], prompt: undefined }, { ...good[0], occurredAt: 'hôm qua' }, { ...good[0], userAnswer: 3 }] as unknown as AnswerHistoryEntry[];
  assert.equal(summarizeMixUps([...broken, ...good])[0]!.mistakes.length, 3);
  assert.deepEqual(summarizeMixUps(broken), []);
  assert.equal(selectMixUpQuestions(pool, 'ni-de', [...broken, ...good], 14).length, 10);
});

test('phiên luyện: 5 câu mỗi bên, không trùng câu, đủ ô chọn, trong bài đã học, câu lâu chưa gặp trước', () => {
  const inScope = (q: QuestionItem, max: number) => Math.max(q.lesson, ...q.auxiliaryLessons) <= max;
  for (const max of [14, 25, 50]) {
    const picked = selectMixUpQuestions(pool, 'ni-de', [], max);
    assert.deepEqual(['に', 'で'].map((p) => picked.filter((q) => q.answer === p).length), [5, 5]);
    assert.equal(new Set(picked.map(sentenceKey)).size, 10);
    assert.ok(picked.every((q) => inScope(q, max) && q.particleBank!.length === 6 && q.particleBank!.includes('に') && q.particleBank!.includes('で')));
    const verbs = selectMixUpQuestions(pool, 'nhom-1-2', [], max);
    assert.deepEqual(['Nhóm 1', 'Nhóm 2'].map((g) => verbs.filter((q) => q.conjugationMeta!.groupLabel === g).length), [5, 5]);
    assert.ok(verbs.every((q) => inScope(q, max)));
    assert.equal(new Set(verbs.map(sentenceKey)).size, 10);
  }
  assert.equal(selectMixUpQuestions(pool, 'tinh-tu-i-na', [], 8).filter((q) => q.conjugationMeta!.groupLabel === 'Tính từ い').length >= 3, true);

  const first = selectMixUpQuestions(pool, 'ni-de', [], 25);
  const second = selectMixUpQuestions(pool, 'ni-de', first.map((q) => right(q)), 25);
  assert.deepEqual(second.filter((q) => first.some((f) => sentenceKey(f) === sentenceKey(q))), []);

  // Hết câu cho một bên, hoặc mã lạ, thì không có phiên.
  for (const id of ['wa-ga', 'wa-ni', 'ni-e', 'to-ya', 'xyz', 'ni', 'ni-de-ga', '']) assert.deepEqual(selectMixUpQuestions(pool, id, [], 50), [], id);
});

test('giải thích: chỉ lấy cặp câu khác đúng một trợ từ, trong các bài đã học', () => {
  const upTo = (n: number) => lessons.filter((l) => l.number <= n);
  for (const id of ['ga-wo', 'ni-de', 'ga-ni', 'wa-ga', 'de-e']) {
    const note = findPairNote(upTo(25), id);
    assert.ok(note?.compare && note.lesson <= 25, id);
  }
  // は chỉ sai chắc chắn sau từ để hỏi, nên lời giải thích phải nói đúng chuyện đó.
  assert.match(findPairNote(upTo(25), 'wa-ga')!.text, /Từ để hỏi/);
  assert.equal(findPairNote([], 'ni-de'), null);
  assert.equal(findPairNote(lessons, 'xyz'), null);
  // Mục soạn thêm sau này tự được nhận.
  const lesson = structuredClone(upTo(1)[0]!);
  assert.equal(findPairNote([lesson], 'wo-de'), null);
  const added = { text: 'mới', compare: { right: '図書館[としょかん]で 読[よ]みます。', wrong: '図書館[としょかん]を 読[よ]みます。' } };
  lesson.grammar[0]!.guide!.usage.push(added);
  assert.deepEqual(findPairNote([lesson], 'wo-de'), { lesson: 1, grammarId: lesson.grammar[0]!.id, ...added });
  const verb = findPairNote(upTo(25), 'nhom-1-2')!;
  assert.deepEqual([verb.lesson, verb.grammarId], [14, 'grupos-verbos']);
  assert.match(verb.text, /nhóm 2.*nhóm 1/u);
  assert.match(findPairNote(upTo(25), 'tinh-tu-i-na')!.compare!.wrong, /じゃありません/);
});

test('nguồn của lần nhầm: tới đúng mẫu câu, mẫu không còn thì chỉ tới bài', () => {
  const q = clozeWith('に', 'で', 1)[0]!;
  const source = mistakeSource(lessons, wrong(q, 'で'));
  assert.equal(source.lesson, q.lesson);
  assert.ok(lessons[q.lesson - 1]!.grammar.some((g) => g.id === source.grammarId));
  assert.deepEqual(mistakeSource(lessons, entry(q, 'で', false, 1, { questionId: 'cloze-04-khong-con-0-0' })), { lesson: q.lesson });
  assert.deepEqual(mistakeSource([], wrong(q, 'で')), { lesson: q.lesson });
});

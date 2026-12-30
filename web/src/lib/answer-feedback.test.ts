import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerFeedback, feedbackSpeech, promptWithAnswer } from './answer-feedback.ts';
import { ALL } from './catalogs-all.ts';
import { adjectiveWhy, verbWhy } from './conjugation-why.ts';
import { AVAILABLE_LESSONS, loadLessons, loadVocabMap } from './lessons.ts';
import { stripFurigana } from './japanese.ts';
import { PARTICLE_ROLES, PARTICLE_USE } from './particle-roles.ts';
import { CONFUSION_PARTICLES, generateQuestions, particleBlanks } from './questions.ts';
import type { QuestionItem } from '../types/index.ts';

const lessons = await loadLessons([...AVAILABLE_LESSONS]);
const pool = generateQuestions(lessons, await loadVocabMap([...AVAILABLE_LESSONS]), ALL.drills.items);
const find = (match: (q: QuestionItem) => boolean) => pool.find(match)!;

test('mỗi loại câu đều có lời giải thích hoặc ví dụ ngoài đúng sai', () => {
  const bare = pool.filter((q) => {
    if (q.id.startsWith('matching-')) return false;
    const { whyVi, example } = answerFeedback(q, { isCorrect: true });
    return !whyVi && !example;
  });
  assert.deepEqual(bare.map((q) => q.id).slice(0, 20), []);
});

test('điền trợ từ: không lặp câu và bản dịch đã có trên màn hình', () => {
  const q = find((item) => !!item.particleBank && item.answer === 'は');
  const wrong = answerFeedback(q, { isCorrect: false, userAnswer: 'で' });
  assert.equal(wrong.sentenceJp, undefined);
  assert.equal(wrong.sentenceVi, undefined);
  assert.equal(wrong.wrongNote, PARTICLE_USE['で']);
  assert.equal(answerFeedback(q, { isCorrect: true, userAnswer: 'は' }).wrongNote, undefined);
});

test('điền trợ từ: câu hiện lại bằng trợ từ người học chọn khi trợ từ đó cũng đúng', () => {
  const q = find((item) => !!item.particleBank && (item.acceptedVariants?.length ?? 0) > 1);
  const other = q.acceptedVariants!.find((variant) => variant !== q.answer)!;
  assert.equal(promptWithAnswer(q, { isCorrect: true, userAnswer: other }), other);
  assert.equal(promptWithAnswer(q, { isCorrect: false, userAnswer: 'x' }), q.answer);
  assert.equal(promptWithAnswer(q), undefined);
  assert.match(answerFeedback(q, { isCorrect: true, userAnswer: other }).whyVi!, new RegExp(`^Ở câu này ${other} cũng đúng`));
});

test('phiên cũ chưa lưu lời giải thích vẫn nói được cách dùng trợ từ', () => {
  const old = { ...find((item) => item.particleBank !== undefined && item.answer === 'は'), whyVi: undefined };
  assert.equal(answerFeedback(old, { isCorrect: true, userAnswer: 'は' }).whyVi, PARTICLE_USE['は']);
});

test('từ vựng: chọn sai thì nói lựa chọn đó là từ nào', () => {
  for (const prefix of ['mc-mean-', 'mc-vi-jp-']) {
    for (const q of pool.filter((item) => item.id.startsWith(prefix)).slice(0, 200)) {
      const wrong = q.options!.find((option) => option !== q.answer);
      if (wrong) assert.ok(answerFeedback(q, { isCorrect: false, userAnswer: wrong }).wrongNote, `${q.id}: ${wrong}`);
    }
  }
});

test('xếp câu: chỉ hiện lại câu đầy đủ khi xếp sai', () => {
  const q = find((item) => item.type === 'reorder');
  assert.equal(answerFeedback(q, { isCorrect: true, userAnswer: '' }).sentenceJp, undefined);
  assert.equal(answerFeedback(q, { isCorrect: false, userAnswer: '' }).sentenceJp, q.explanationJp);
});

test('nút nghe đọc câu hoàn chỉnh, không đọc chỗ trống hay mũi tên', () => {
  for (const q of pool) assert.doesNotMatch(feedbackSpeech(q), /＿|→|\[/, q.id);
});

test('chia thể: lời giải thích dựng lại đúng đáp án', () => {
  for (const q of pool.filter((item) => item.conjugationMeta)) {
    const { groupLabel, baseReading } = q.conjugationMeta!;
    const base = stripFurigana(baseReading!);
    const added = /(?:thành|thêm) (?:よ rồi thêm )?([ぁ-ん]+)\.|phải nhớ: ([ぁ-ん]+)\./.exec(q.whyVi!);
    const answer = q.answer as string;
    assert.ok(answer.endsWith(added?.[1] ?? added?.[2] ?? '#') || /thành [ぁ-ん], rồi thêm|không phải|đổi thành/.test(q.whyVi!), `${q.id} ${base} ${groupLabel}: ${q.whyVi}`);
  }
});

test('chia thể: các trường hợp dễ sai', () => {
  assert.equal(verbWhy({ group: 1, masu: 'いきます' }, 'te', 'いって'), 'いきます là trường hợp riêng của nhóm 1: き đổi thành って, không phải いて.');
  assert.equal(verbWhy({ group: 1, masu: 'かきます' }, 'te', 'かいて'), 'Động từ nhóm 1 có き đứng trước ます thì đổi き thành いて.');
  assert.equal(verbWhy({ group: 1, masu: 'のみます' }, 'ta', 'のんだ'), 'Động từ nhóm 1 có み, に, び đứng trước ます thì đổi âm đó thành んだ.');
  assert.equal(verbWhy({ group: 1, masu: 'かいます' }, 'nai', 'かわない'), 'Động từ nhóm 1: đổi âm trước ます từ い thành わ, rồi thêm ない.');
  assert.equal(verbWhy({ group: 1, masu: 'あります' }, 'nai', 'ない'), 'あります là trường hợp riêng, phải nhớ: ない.');
  assert.equal(verbWhy({ group: 2, masu: 'たべます' }, 'dictionary', 'たべる'), 'Động từ nhóm 2: bỏ ます rồi thêm る.');
  assert.equal(verbWhy({ group: 3, masu: 'きます' }, 'nai', 'こない'), 'Động từ nhóm 3 phải nhớ riêng: きます đổi thành こない.');
  assert.equal(verbWhy({ group: 3, masu: 'べんきょうします' }, 'te', 'べんきょうして'), 'Động từ nhóm 3 phải nhớ riêng: します đổi thành して.');
  assert.equal(adjectiveWhy('adj-i', 'いい', 'よくないです'), 'いい là trường hợp riêng: đổi thành よ rồi thêm くないです.');
  assert.equal(adjectiveWhy('adj-na', 'きれい', 'きれいじゃありません'), 'Tính từ đuôi な: giữ nguyên きれい, thêm じゃありません.');
});

test('mỗi trợ từ có vai trò và lời nói cách dùng', () => {
  const particles = Object.keys(CONFUSION_PARTICLES);
  assert.deepEqual(particles.filter((p) => !PARTICLE_USE[p]), []);
  assert.deepEqual(particles.filter((p) => !Object.values(PARTICLE_ROLES).some((role) => role.particle === p)), []);
});

test('mỗi chỗ trống trợ từ có vai trò đúng trợ từ, đúng cụm từ đứng trước', () => {
  for (const lesson of lessons) for (const point of lesson.grammar) point.examples.forEach((example, i) => {
    const matches = particleBlanks(example.jp).map(({ match }) => match);
    const at = `bài ${lesson.number} ${point.id} ví dụ ${i + 1}`;
    assert.equal(example.particles?.length ?? 0, matches.length, `${at}: thiếu vai trò trợ từ`);
    matches.forEach((match, k) => {
      const use = example.particles![k]!;
      const role = PARTICLE_ROLES[use.role];
      assert.equal(role.particle, match[1], `${at} trợ từ ${k + 1}`);
      assert.ok(example.jp.slice(0, match.index).endsWith(use.noun), `${at} trợ từ ${k + 1}: noun`);
      assert.equal(role.why.includes('{v}'), !!use.predicate, `${at} trợ từ ${k + 1}: predicate`);
      if (use.predicate) assert.ok(example.jp.slice(match.index).includes(use.predicate), `${at} trợ từ ${k + 1}: predicate`);
    });
  });
});

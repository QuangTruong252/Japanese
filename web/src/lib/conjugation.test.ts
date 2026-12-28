import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { VocabWord } from '../types/index.ts';
import { cleanDisplayWord, conjugationQuestions } from './conjugation.ts';
import { conjTargetIdForSaved } from './conjugation-targets.ts';
import { isConjugation } from './filter.ts';
import { AVAILABLE_LESSONS, loadLessons, loadVocab } from './lessons.ts';
import { checkOptionAnswer, checkTextAnswer } from './practice.ts';
import { LAST_LESSON } from './lesson-range.ts';

function seededRng(seed = 42): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const lessons = await loadLessons([...AVAILABLE_LESSONS]);
const vocabByLesson = new Map<number, VocabWord[]>(
  await Promise.all(
    AVAILABLE_LESSONS.map(async (n) => [n, await loadVocab(n)] as const),
  ),
);

const allQuestions = conjugationQuestions(lessons, vocabByLesson, seededRng(1337));

test('bài 1–3 trả 0 câu; mọi bài 4..25 trả >= 10 câu, đủ mc & cloze, id duy nhất bắt đầu bằng conj-', () => {
  const seenIds = new Set<string>();
  for (const q of allQuestions) {
    assert.equal(isConjugation(q), true, `id phải có tiền tố conj-: ${q.id}`);
    assert.equal(seenIds.has(q.id), false, `id bị trùng: ${q.id}`);
    seenIds.add(q.id);
    assert.match(q.targetId, /^(grammar-\d{2}-\d{2}|conj-[a-z-]+)$/);
    assert.ok(q.auxiliaryLessons.length > 0, `thiếu auxiliaryLessons ở ${q.id}`);
    for (const aux of q.auxiliaryLessons) {
      assert.ok(aux <= q.lesson, `auxiliaryLesson ${aux} vượt lesson ${q.lesson} ở ${q.id}`);
    }
    assert.ok(q.auxiliaryLessons.includes(q.lesson), `auxiliaryLessons phải gồm bài của câu: ${q.id}`);
    assert.ok(q.conjugationMeta?.formLabel, `thiếu formLabel ở ${q.id}`);
    assert.ok(q.conjugationMeta?.baseReading, `thiếu baseReading ở ${q.id}`);
    assert.ok(q.conjugationMeta?.groupLabel, `thiếu groupLabel ở ${q.id}`);
    assert.ok(q.explanationJp?.includes(' → '), `explanationJp sai định dạng ở ${q.id}`);
    assert.ok(q.explanationVi?.includes(' · '), `explanationVi sai định dạng ở ${q.id}`);
  }

  for (const n of [1, 2, 3]) {
    const qs = allQuestions.filter((q) => q.lesson === n);
    assert.equal(qs.length, 0, `bài ${n} không được sinh câu chia thể`);
  }

  for (let n = 4; n <= LAST_LESSON; n++) {
    const qs = allQuestions.filter((q) => q.lesson === n);
    assert.ok(qs.length >= 10, `bài ${n} chỉ có ${qs.length} câu (< 10)`);
    assert.ok(qs.some((q) => q.type === 'mc'), `bài ${n} thiếu câu mc`);
    assert.ok(qs.some((q) => q.type === 'cloze'), `bài ${n} thiếu câu cloze`);
  }
});

test('mọi câu mc có đúng 4 options duy nhất chứa answer; cloze chấp nhận answer; không lộ ghi chú kết hợp', () => {
  for (const q of allQuestions) {
    assert.equal(typeof q.answer, 'string');
    const answer = q.answer as string;
    assert.equal(answer.includes('〜'), false, `answer chứa 〜 ở ${q.id}: ${answer}`);
    assert.equal(answer.includes('['), false, `answer chứa [ ở ${q.id}: ${answer}`);
    assert.equal(q.prompt.includes('〜'), false, `prompt chứa 〜 ở ${q.id}: ${q.prompt}`);
    assert.equal(q.prompt.includes('・'), false, `prompt chứa ・ ở ${q.id}: ${q.prompt}`);

    if (q.type === 'mc') {
      assert.ok(Array.isArray(q.options), `thiếu options ở ${q.id}`);
      assert.equal(q.options.length, 4, `mc phải có đúng 4 options ở ${q.id}`);
      assert.equal(new Set(q.options).size, 4, `options trùng lặp ở ${q.id}: ${q.options.join(', ')}`);
      assert.ok(q.options.includes(answer), `options không chứa answer ở ${q.id}`);
      assert.equal(checkOptionAnswer(answer, q), true);
    } else if (q.type === 'cloze') {
      assert.deepEqual(q.acceptedVariants, [answer], `acceptedVariants sai ở ${q.id}`);
      assert.equal(checkTextAnswer(answer, q), true);
    } else {
      assert.fail(`loại câu không mong đợi: ${q.type}`);
    }
  }
});

test('kiểm tra các ngoại lệ chia thể N5 cốt lõi', () => {
  const findExact = (lesson: number, baseReading: string, expectedAnswer: string) =>
    allQuestions.find(
      (q) =>
        q.lesson === lesson &&
        q.conjugationMeta?.baseReading === baseReading &&
        q.answer === expectedAnswer,
    );

  // 行きます → いって (L14) / いった (L19)
  assert.ok(findExact(14, 'いきます', 'いって'), 'thiếu 行きます → いって ở bài 14');
  assert.ok(findExact(19, 'いきます', 'いった'), 'thiếu 行きます → いった ở bài 19');

  // 来ます → きて / こない / くる / きた
  assert.ok(findExact(14, 'きます', 'きて'), 'thiếu 来ます → きて ở bài 14');
  assert.ok(findExact(17, 'きます', 'こない'), 'thiếu 来ます → こない ở bài 17');
  assert.ok(findExact(18, 'きます', 'くる'), 'thiếu 来ます → くる ở bài 18');
  assert.ok(findExact(19, 'きます', 'きた'), 'thiếu 来ます → きた ở bài 19');

  // します → して / しない / する / した
  assert.ok(findExact(14, 'します', 'して'), 'thiếu します → して ở bài 14');
  assert.ok(findExact(17, 'します', 'しない'), 'thiếu します → しない ở bài 17');
  assert.ok(findExact(18, 'します', 'する'), 'thiếu します → する ở bài 18');
  assert.ok(findExact(19, 'します', 'した'), 'thiếu します → した ở bài 19');

  // あります → ない (L17) và なかった (L21)
  assert.ok(findExact(17, 'あります', 'ない'), 'thiếu あります → ない ở bài 17');
  assert.ok(findExact(21, 'あります', 'なかった'), 'thiếu あります → なかった ở bài 21');

  // いい → よくないです (L8) / よかったです (L12) / よくなかったです (L12)
  assert.ok(findExact(8, 'いい', 'よくないです'), 'thiếu いい → よくないです ở bài 8');
  assert.ok(findExact(12, 'いい', 'よかったです'), 'thiếu いい → よかったです ở bài 12');
  assert.ok(findExact(12, 'いい', 'よくなかったです'), 'thiếu いい → よくなかったです ở bài 12');
});

test('bài 27 chia đúng thể khả năng, bài 28 nối đúng ながら, lựa chọn sai không trùng đáp án đúng', () => {
  const answers = (lesson: number) =>
    new Map(allQuestions.filter((q) => q.lesson === lesson).map((q) => [q.conjugationMeta?.baseReading, q.answer]));
  const potential = answers(27);
  for (const [base, answer] of [
    ['します', 'できる'], ['きます', 'こられる'], ['よみます', 'よめる'], ['たべます', 'たべられる'],
    ['かいます', 'かえる'], ['はしります', 'はしれる'], ['とびます', 'とべる'], ['たてます', 'たてられる'],
  ]) assert.equal(potential.get(base), answer, `thể khả năng của ${base}`);
  for (const base of ['みえます', 'きこえます', 'できます']) assert.equal(potential.has(base), false, `${base} không có thể khả năng`);
  const nagara = answers(28);
  assert.equal(nagara.get('おどります'), 'おどりながら');
  assert.equal(nagara.get('メモします'), 'メモしながら');
  for (const q of allQuestions.filter((x) => x.lesson >= 27 && x.type === 'mc')) {
    assert.equal(new Set(q.options).size, 4, `${q.id}: ${q.options}`);
  }
});

test('các thể mới của bài 31–50 chia đúng ở cả ba nhóm', () => {
  const answers = (lesson: number, form: string) =>
    new Map(allQuestions.filter((q) => q.lesson === lesson && q.id.includes(`-${form}-`)).map((q) => [q.conjugationMeta?.baseReading, q.answer]));
  const expected: [number, string, Record<string, string>][] = [
    [31, 'volitional', { いきます: 'いこう', はなします: 'はなそう', つづけます: 'つづけよう', きます: 'こよう', します: 'しよう' }],
    [33, 'imperative', { いきます: 'いけ', まもります: 'まもれ', にげます: 'にげろ', きます: 'こい', します: 'しろ' }],
    [33, 'prohibitive', { いきます: 'いくな', さわぎます: 'さわぐな', あきらめます: 'あきらめるな', きます: 'くるな' }],
    [35, 'ba', { かきます: 'かけば', かわります: 'かわれば', たべます: 'たべれば', きます: 'くれば', します: 'すれば' }],
    [37, 'passive', { ふみます: 'ふまれる', おこないます: 'おこなわれる', ほめます: 'ほめられる', きます: 'こられる', します: 'される' }],
    [48, 'causative', { いきます: 'いかせる', まちます: 'またせる', たべます: 'たべさせる', きます: 'こさせる', します: 'させる' }],
    [49, 'sonkei', { かきます: 'かかれます', おきます: 'おきられます', きます: 'こられます' }],
    [50, 'kenjou', { もちます: 'おもちします', とどけます: 'おとどけします' }],
  ];
  for (const [lesson, form, pairs] of expected) {
    const got = answers(lesson, form);
    for (const [base, answer] of Object.entries(pairs)) assert.equal(got.get(base), answer, `bài ${lesson} ${form} của ${base}`);
  }
});

test('không rò rỉ thể trước bài học trong lộ trình Minna N5 và nhãn không lộ đuôi đáp án', () => {
  const LEAKY_LABEL_RE = /〜(ません|ました|ませんでした|たい|たくない|なかった)/;
  for (const q of allQuestions) {
    const label = q.conjugationMeta?.formLabel ?? '';
    assert.equal(LEAKY_LABEL_RE.test(label), false, `nhãn gợi ý đuôi đáp án ở ${q.id}: ${label}`);
    if (q.lesson < 14) {
      assert.equal(q.id.includes('-te-'), false, `rò rỉ thể て ở bài ${q.lesson}: ${q.id}`);
    }
    if (q.lesson < 17) {
      assert.equal(q.id.includes('-nai-'), false, `rò rỉ thể ない ở bài ${q.lesson}: ${q.id}`);
    }
    if (q.lesson < 18) {
      assert.equal(q.id.includes('-dictionary-'), false, `rò rỉ 辞書形 ở bài ${q.lesson}: ${q.id}`);
    }
    if (q.lesson < 19) {
      assert.equal(q.id.includes('-ta-'), false, `rò rỉ thể た ở bài ${q.lesson}: ${q.id}`);
    }
    if (q.lesson < 27) {
      assert.equal(q.id.includes('-potential-'), false, `rò rỉ thể khả năng ở bài ${q.lesson}: ${q.id}`);
    }
    for (const [form, first] of Object.entries({ volitional: 31, imperative: 33, prohibitive: 33, ba: 35, passive: 37, causative: 48, sonkei: 49, kenjou: 50 })) {
      if (q.lesson < first) assert.equal(q.id.includes(`-${form}-`), false, `rò rỉ ${form} ở bài ${q.lesson}: ${q.id}`);
    }
    if (q.lesson < 28) {
      assert.equal(q.id.includes('-nagara-'), false, `rò rỉ ながら ở bài ${q.lesson}: ${q.id}`);
    }
  }
});

test('distractor phản ánh lỗi chia nhầm nhóm/đuôi thực tế', () => {
  // 泳ぎます → およいで (bài 13 trong verbs.json → kiểm tra khi bài 14–16 có hoặc kiểm trên およいで/たべて/よくないです)
  const iiNegMc = allQuestions.find(
    (q) => q.lesson === 8 && q.type === 'mc' && q.conjugationMeta?.baseReading === 'いい' && q.answer === 'よくないです',
  );
  if (iiNegMc) {
    assert.ok(iiNegMc.options?.includes('いくないです'), 'いい → よくないです nên có distractor いくないです');
  }

  // Nhóm 2 bài 14: つけます / 教えます / 閉めます → distractor kiểu nhóm 1 (〜って)
  const g2TeMc = allQuestions.find(
    (q) => q.lesson === 14 && q.type === 'mc' && q.conjugationMeta?.groupLabel === 'Nhóm 2',
  );
  assert.ok(g2TeMc, 'bài 14 phải có câu mc động từ Nhóm 2');
  const stem = g2TeMc.conjugationMeta!.baseReading!.slice(0, -2);
  assert.ok(g2TeMc.options?.includes(`${stem}って`), `Nhóm 2 thể て nên có distractor ${stem}って`);
});

test('cleanDisplayWord giữ furigana, bỏ phần sau ・ và ghi chú kết hợp kể cả ngoặc lồng', () => {
  assert.equal(cleanDisplayWord('会[あ]います[ともだちに〜]'), '会[あ]います');
  assert.equal(cleanDisplayWord('多[おお]い[人[ひと]が〜]'), '多[おお]い');
  assert.equal(cleanDisplayWord('速[はや]い・早[はや]い'), '速[はや]い');
  assert.equal(cleanDisplayWord('静[しず]か[な]'), '静[しず]か[な]');
});

test('bỏ qua tính từ có dấu cách trong kana hoặc adjective-i không kết thúc bằng い', () => {
  const lesson8 = lessons.find((l) => l.number === 8)!;
  const fakeVocab = new Map<number, VocabWord[]>([
    [
      8,
      [
        {
          id: 'bad-space',
          lesson: 8,
          word: 'せが 高[たか]い',
          kana: 'せが たかい',
          meaning: { vi: 'cao (dáng người)' },
          type: 'adjective-i',
        },
        {
          id: 'bad-ending',
          lesson: 8,
          word: '変[へん]',
          kana: 'へん',
          meaning: { vi: 'kỳ lạ' },
          type: 'adjective-i',
        },
        {
          id: 'good-adj',
          lesson: 8,
          word: '高[たか]い',
          kana: 'たかい',
          meaning: { vi: 'cao, đắt' },
          type: 'adjective-i',
        },
      ],
    ],
  ]);

  const qs = conjugationQuestions([lesson8], fakeVocab, seededRng(1));
  assert.equal(qs.some((q) => q.id.includes('bad-space')), false);
  assert.equal(qs.some((q) => q.id.includes('bad-ending')), false);
  assert.equal(qs.some((q) => q.id.includes('good-adj') && q.answer === 'たかくないです'), true);
});

test('conjugationQuestions không truyền rng vẫn trả danh sách id ổn định giữa các lần gọi', () => {
  const first = conjugationQuestions(lessons, vocabByLesson).map((q) => q.id);
  const second = conjugationQuestions(lessons, vocabByLesson).map((q) => q.id);
  assert.deepEqual(first, second);
});

const lessonByNumber = new Map(lessons.map((l) => [l.number, l]));

test('mọi câu chia thể bài 4–50 trỏ tới điểm ngữ pháp có thật thuộc bài <= bài đang luyện, không rơi về conj-', () => {
  const conj = allQuestions.filter((q) => q.lesson >= 4);
  assert.ok(conj.length > 1000);
  for (const q of conj) {
    const m = /^grammar-(\d{2})-(\d{2})$/.exec(q.targetId);
    assert.ok(m, `targetId không phải điểm ngữ pháp: ${q.targetId} (${q.id})`);
    const lesson = Number(m[1]);
    assert.ok(lesson <= q.lesson, `${q.id} trỏ tới bài sau: ${q.targetId}`);
    assert.ok(lessonByNumber.get(lesson)?.grammar[Number(m[2]) - 1], `${q.targetId} không có điểm ngữ pháp (${q.id})`);
  }
});

test('mỗi mục tiêu chia thể đều có ít nhất một câu của đúng bài chứa nó (ôn đến hạn tìm lại được)', () => {
  const targets = new Set(allQuestions.map((q) => q.targetId));
  for (const id of targets) {
    const lesson = Number(id.slice(8, 10));
    assert.ok(
      allQuestions.some((q) => q.targetId === id && q.lesson === lesson),
      `${id} không có câu nào ở bài ${lesson}`,
    );
  }
});

test('bài 4 chỉ trỏ điểm 02 (động từ lịch sự), bài 27 khả năng trỏ 27-01, bài 17–19 trỏ điểm chia của chính bài', () => {
  const of = (lesson: number) => new Set(allQuestions.filter((q) => q.lesson === lesson).map((q) => q.targetId));
  assert.deepEqual([...of(4)], ['grammar-04-02']);
  assert.deepEqual([...of(27)], ['grammar-27-01']);
  assert.deepEqual([...of(17)], ['grammar-17-01']);
  assert.deepEqual([...of(18)], ['grammar-18-01']);
  assert.deepEqual([...of(19)], ['grammar-19-01']);
  assert.ok(of(16).has('grammar-16-01'));
  assert.ok(of(29).has('grammar-14-02'));
});

test('targetId chỉ phụ thuộc (thể, loại từ, bài mở phiên): sinh một bài hay đủ 50 bài đều như nhau, khớp bản lưu trong nháp', () => {
  for (const lesson of lessons.filter((l) => l.number >= 4)) {
    const alone = conjugationQuestions([lesson], vocabByLesson, seededRng(1337));
    assert.ok(alone.length > 0);
    const full = new Map(allQuestions.map((q) => [q.id, q.targetId]));
    for (const q of alone) {
      assert.match(q.targetId, /^grammar-\d{2}-\d{2}$/, `bài ${lesson.number} luyện một mình ra ${q.targetId} (${q.id})`);
      assert.equal(conjTargetIdForSaved(q), q.targetId, q.id);
      if (full.has(q.id)) assert.equal(full.get(q.id), q.targetId, q.id);
    }
  }
});

test('điểm dạy trong bảng khớp id và vị trí trong dữ liệu bài', () => {
  const ids = new Set(allQuestions.map((q) => q.targetId));
  const expected: Record<string, string> = {
    'grammar-04-02': 'verbos-masu', 'grammar-08-02': 'predicado-adjetivo', 'grammar-12-01': 'pasado-nominal',
    'grammar-12-02': 'pasado-adjetivo-i', 'grammar-13-02': 'tai-desu', 'grammar-14-02': 'forma-te',
    'grammar-16-01': 'te-encadenar', 'grammar-17-01': 'forma-nai', 'grammar-18-01': 'forma-diccionario',
    'grammar-19-01': 'forma-ta', 'grammar-20-01': 'estilos', 'grammar-27-01': 'kanoukei', 'grammar-28-01': 'nagara',
    'grammar-31-01': 'ikoukei', 'grammar-33-01': 'meirei-kinshi', 'grammar-35-01': 'jouken-ba', 'grammar-37-01': 'ukemi-hito',
    'grammar-48-01': 'shieki-o', 'grammar-49-01': 'sonkei-rareru', 'grammar-50-01': 'o-shimasu',
  };
  assert.deepEqual([...ids].sort(), Object.keys(expected).sort());
  for (const [target, grammarId] of Object.entries(expected)) {
    const lesson = lessonByNumber.get(Number(target.slice(8, 10)))!;
    assert.equal(lesson.grammar[Number(target.slice(11)) - 1]?.id, grammarId, target);
  }
});

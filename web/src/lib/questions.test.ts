import { test } from 'node:test';
import { ALL } from './catalogs-all.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildAuxiliaryIndex,
  clearQuestionsCache,
  extractAuxiliaryLessons,
  generateQuestions,
  meaningsOverlap,
  PARTICLE_PATTERN,
} from './questions.ts';
import { checkTextAnswer } from './practice.ts';
import { cleanDisplayWord } from './conjugation.ts';
import { stripFurigana } from './japanese.ts';
import type { Lesson, VocabWord } from '../types/index.ts';

test('buildAuxiliaryIndex & extractAuxiliaryLessons: quét từ dài trước ngắn', () => {
  const vocabMap = new Map<number, VocabWord[]>([
    [
      1,
      [
        {
          id: '01-01',
          lesson: 1,
          word: '会社[かいしゃ]',
          kana: 'かいしゃ',
          meaning: { vi: 'công ty' },
          type: 'noun',
        },
      ],
    ],
    [
      2,
      [
        {
          id: '02-01',
          lesson: 2,
          word: '会社員[かいしゃいん]',
          kana: 'かいしゃいん',
          meaning: { vi: 'nhân viên công ty' },
          type: 'noun',
        },
      ],
    ],
  ]);

  const index = buildAuxiliaryIndex(vocabMap);
  const lessons = extractAuxiliaryLessons('私[わたし]は 会社員[かいしゃいん]です。', index);
  assert.deepEqual(lessons, [2]);
});

test('PARTICLE_PATTERN khớp sau ngoặc ], katakana và từ hiragana phổ biến; không khớp câu thuần kana liền nhau', () => {
  const cases: [string, string[]][] = [
    ['私[わたし]は 学生[がくせい]です。', ['は']],
    ['これは 辞書[じしょ]です。', ['は']],
    ['サントスさんは 学生[がくせい]じゃありません。', ['は']],
    ['コンピューターの 本[ほん]です。', ['の']],
  ];
  for (const [sentence, expected] of cases) {
    const matches = [...sentence.matchAll(PARTICLE_PATTERN)].map((m) => m[1]);
    assert.deepEqual(matches, expected, `Sai với câu: ${sentence}`);
  }

  const kanaSentence = 'わたしはがくせいです';
  const kanaMatches = [...kanaSentence.matchAll(PARTICLE_PATTERN)];
  assert.equal(kanaMatches.length, 0);

  const itsumoLessons: Lesson[] = [
    {
      level: 'n5',
      number: 1,
      title: { vi: 'Bài 1' },
      description: { vi: 'Mô tả' },
      grammar: [
        {
          id: '01-itsumo',
          title: { vi: 'いつも' },
          pattern: { vi: 'いつも V' },
          explanation: { vi: 'Luôn luôn' },
          examples: [{ jp: 'いつも 勉強[べんきょう]します。', translation: { vi: 'Tôi luôn học bài.' } }],
        },
      ],
    },
  ];
  clearQuestionsCache();
  const itsumoQs = generateQuestions(itsumoLessons, new Map(), ALL.drills.items);
  assert.equal(itsumoQs.some((q) => q.type === 'cloze' && q.targetId === 'particle-mo'), false);
});

test('generateQuestions sinh đủ 5 dạng bài và tuân thủ các điều kiện lọc', () => {
  const mockLessons: Lesson[] = [
    {
      level: 'n5',
      number: 1,
      title: { vi: 'Bài 1' },
      description: { vi: 'Mô tả bài 1' },
      sourceRef: { book: 'Minna no Nihongo I', pages: '1-10' },
      grammar: [
        {
          id: '01-01',
          title: { vi: 'N1 は N2 です' },
          pattern: { vi: 'N1 は N2 です' },
          explanation: { vi: 'Giải thích' },
          examples: [
            {
              jp: '私[わたし]は 明日[あした] 京都[きょうと]へ 行[い]きます。',
              translation: { vi: 'Tôi ngày mai đi Kyoto.' },
            },
            { jp: '学生[がくせい] です。', translation: { vi: 'Là học sinh.' } },
          ],
        },
      ],
    },
  ];

  const mockVocab = new Map<number, VocabWord[]>([
    [
      1,
      [
        { id: '01-01', lesson: 1, word: '私[わたし]', kana: 'わたし', meaning: { vi: 'tôi' }, type: 'pronoun' },
        { id: '01-02', lesson: 1, word: '学生[がくせい]', kana: 'がくせい', meaning: { vi: 'học sinh' }, type: 'noun' },
        { id: '01-03', lesson: 1, word: '先生[せんせい]', kana: 'せんせい', meaning: { vi: 'giáo viên' }, type: 'noun' },
        { id: '01-04', lesson: 1, word: '会社員[かいしゃいん]', kana: 'かいしゃいん', meaning: { vi: 'nhân viên' }, type: 'noun' },
        { id: '01-05', lesson: 1, word: '医者[いしゃ]', kana: 'いしゃ', meaning: { vi: 'bác sĩ' }, type: 'noun' },
      ],
    ],
  ]);

  const questions = generateQuestions(mockLessons, mockVocab, ALL.drills.items);
  const types = new Set(questions.map((q) => q.type));

  assert.ok(types.has('mc'), 'Phải có câu hỏi mc');
  assert.ok(types.has('matching'), 'Phải có câu hỏi matching');
  assert.ok(types.has('cloze'), 'Phải có câu hỏi cloze');
  assert.ok(types.has('reorder'), 'Phải có câu hỏi reorder');
  assert.ok(types.has('listening'), 'Phải có câu hỏi listening');

  const mc = questions.find((q) => q.type === 'mc');
  assert.match(mc!.targetId, /^vocab-01-\d{2}$/);

  const cloze = questions.find((q) => q.type === 'cloze');
  assert.match(cloze!.targetId, /^particle-/);

  const reorder = questions.find((q) => q.type === 'reorder');
  assert.match(reorder!.targetId, /^grammar-01-01$/);
});

test('generateQuestions memo hóa kết quả theo tập bài học', () => {
  clearQuestionsCache();

  const mockLessons: Lesson[] = [
    {
      level: 'n5',
      number: 1,
      title: { vi: 'Bài 1' },
      description: { vi: 'Mô tả' },
      grammar: [],
    },
  ];
  const mockVocab = new Map<number, VocabWord[]>([
    [1, [{ id: '01-01', lesson: 1, word: '私[わたし]', kana: 'わたし', meaning: { vi: 'tôi' }, type: 'pronoun' }]],
  ]);

  const q1 = generateQuestions(mockLessons, mockVocab, ALL.drills.items);
  const q2 = generateQuestions(mockLessons, mockVocab, ALL.drills.items);
  assert.equal(q1, q2);

  clearQuestionsCache();
  const q3 = generateQuestions(mockLessons, mockVocab, ALL.drills.items);
  assert.notEqual(q1, q3);
  assert.equal(q3.length, q1.length);
});

test('không sinh câu hỏi cách đọc cho từ không có kanji (đề bài trùng đáp án)', () => {
  clearQuestionsCache();
  const mockLessons: Lesson[] = [
    { level: 'n5', number: 2, title: { vi: 'Bài 2' }, description: { vi: 'Mô tả' }, grammar: [] },
  ];
  const mockVocab = new Map<number, VocabWord[]>([
    [
      2,
      [
        { id: '02-01', lesson: 2, word: 'いいえ', kana: 'いいえ', meaning: { vi: 'không' }, type: 'expression' },
        { id: '02-02', lesson: 2, word: 'テレビ', kana: 'テレビ', meaning: { vi: 'ti vi' }, type: 'noun' },
        { id: '02-03', lesson: 2, word: '本[ほん]', kana: 'ほん', meaning: { vi: 'sách' }, type: 'noun' },
      ],
    ],
  ]);
  const questions = generateQuestions(mockLessons, mockVocab, ALL.drills.items);

  assert.equal(questions.find((q) => q.id === 'mc-read-vocab-02-01'), undefined);
  assert.equal(questions.find((q) => q.id === 'mc-read-vocab-02-02'), undefined);
  assert.ok(questions.find((q) => q.id === 'mc-read-vocab-02-03'));
  assert.ok(questions.find((q) => q.id === 'mc-mean-vocab-02-01'));
  for (const q of questions.filter((q) => q.id.startsWith('mc-read-'))) {
    assert.notEqual(q.prompt, q.answer);
  }
});

test('sinh câu hỏi MC Đọc và Nghĩa từ động từ sử dụng thể từ điển và đáp án kana từ điển', () => {
  const mockLessons: Lesson[] = [
    {
      level: 'n5',
      number: 7,
      title: { vi: 'Bài 7' },
      description: { vi: 'Mô tả bài 7' },
      grammar: [],
    },
  ];
  const mockVocab = new Map<number, VocabWord[]>([
    [
      7,
      [
        {
          id: 'kirimasu',
          lesson: 7,
          word: '切[き]る',
          kana: 'きる',
          meaning: { vi: 'cắt' },
          type: 'verb-godan',
          verbGroup: 1,
          verbForms: {
            dictionary: '切[き]る',
            dictionaryKana: 'きる',
            masu: '切[き]ります',
            masuKana: 'きります',
          },
        },
      ],
    ],
  ]);
  const questions = generateQuestions(mockLessons, mockVocab, ALL.drills.items);
  const readQ = questions.find((q) => q.id === 'mc-read-vocab-07-01');
  assert.ok(readQ);
  assert.equal(readQ.prompt, '切る');
  assert.equal(readQ.answer, 'きる');

  const meanQ = questions.find((q) => q.id === 'mc-mean-vocab-07-01');
  assert.ok(meanQ);
  assert.equal(meanQ.prompt, '切[き]る');
  assert.equal(meanQ.answer, 'cắt');
});


test('câu chọn cách đọc kèm từ + cách đọc + nghĩa để hiện sau khi trả lời; câu từ→nghĩa không thêm (đã lộ cả hai)', () => {
  const word = { id: 'tokoro', lesson: 1, word: '所[ところ]', kana: 'ところ', meaning: { vi: 'nơi, chỗ' }, type: 'noun' } as unknown as VocabWord;
  const questions = generateQuestions([], new Map([[1, [word]]]), ALL.drills.items);
  const read = questions.find((q) => q.id === 'mc-read-vocab-01-01')!;
  assert.equal(read.explanationJp, '所[ところ]');
  assert.equal(read.explanationVi, 'ところ · nơi, chỗ');
  assert.equal(questions.find((q) => q.id === 'mc-mean-vocab-01-01')!.explanationVi, undefined);
  assert.equal(questions.find((q) => q.id === 'mc-vi-jp-vocab-01-01'), undefined);
});

test('mc-mean ưu tiên distractor cùng nhóm loại từ (gom các loại động từ) và chỉ bổ sung nhóm khác khi thiếu', () => {
  clearQuestionsCache();
  const mockVocab = new Map<number, VocabWord[]>([
    [
      4,
      [
        { id: '04-01', lesson: 4, word: '行[い]く', kana: 'いく', meaning: { vi: 'đi' }, type: 'verb-godan' },
        { id: '04-02', lesson: 4, word: '食[た]べる', kana: 'たべる', meaning: { vi: 'ăn' }, type: 'verb-ichidan' },
        { id: '04-03', lesson: 4, word: '来[く]る', kana: 'くる', meaning: { vi: 'đến' }, type: 'verb-irregular' },
        { id: '04-04', lesson: 4, word: '飲[の]む', kana: 'のむ', meaning: { vi: 'uống' }, type: 'verb-godan' },
        { id: '04-05', lesson: 4, word: '本[ほん]', kana: 'ほん', meaning: { vi: 'sách' }, type: 'noun' },
        { id: '04-06', lesson: 4, word: '辞書[じしょ]', kana: 'じしょ', meaning: { vi: 'từ điển' }, type: 'noun' },
      ],
    ],
  ]);

  const questions = generateQuestions([], mockVocab, ALL.drills.items);
  const verbQ = questions.find((q) => q.id === 'mc-mean-vocab-04-01')!;
  assert.equal(verbQ.answer, 'đi');
  assert.equal(verbQ.explanationVi, undefined);
  assert.deepEqual(verbQ.options, ['uống', 'ăn', 'đi', 'đến'].sort());

  const nounQ = questions.find((q) => q.id === 'mc-mean-vocab-04-05')!;
  assert.equal(nounQ.options!.length, 4);
  assert.ok(nounQ.options!.includes('sách'));
  assert.ok(nounQ.options!.includes('từ điển'));
});

test('mc-vi-jp sinh câu Việt → Nhật với prompt, options cùng loại từ, answer và explanation đúng', () => {
  clearQuestionsCache();
  const mockVocab = new Map<number, VocabWord[]>([
    [
      5,
      [
        { id: '05-01', lesson: 5, word: '行[い]く', kana: 'いく', meaning: { vi: 'đi' }, type: 'verb-godan' },
        { id: '05-02', lesson: 5, word: '食[た]べる', kana: 'たべる', meaning: { vi: 'ăn' }, type: 'verb-ichidan' },
        { id: '05-03', lesson: 5, word: '来[く]る', kana: 'くる', meaning: { vi: 'đến' }, type: 'verb-irregular' },
        { id: '05-04', lesson: 5, word: '飲[の]む', kana: 'のむ', meaning: { vi: 'uống' }, type: 'verb-godan' },
        { id: '05-05', lesson: 5, word: '本[ほん]', kana: 'ほん', meaning: { vi: 'sách' }, type: 'noun' },
      ],
    ],
  ]);

  const questions = generateQuestions([], mockVocab, ALL.drills.items);
  const viJp = questions.find((q) => q.id === 'mc-vi-jp-vocab-05-01')!;
  assert.ok(viJp);
  assert.equal(viJp.type, 'mc');
  assert.equal(viJp.lesson, 5);
  assert.deepEqual(viJp.auxiliaryLessons, [5]);
  assert.equal(viJp.targetId, 'vocab-05-01');
  assert.equal(viJp.prompt, 'đi');
  assert.equal(viJp.context, 'Chọn từ tiếng Nhật đúng');
  assert.equal(viJp.answer, '行[い]く');
  assert.equal(viJp.explanationJp, '行[い]く');
  assert.equal(viJp.explanationVi, 'いく · đi');
  assert.deepEqual(viJp.options, ['行[い]く', '食[た]べる', '来[く]る', '飲[の]む'].sort());
});

test('câu cloze trợ từ tự sinh gắn particleBank gồm 6 trợ từ duy nhất chứa đáp án', () => {
  clearQuestionsCache();
  const mockLessons: Lesson[] = [
    {
      level: 'n5',
      number: 2,
      title: { vi: 'Bài 2' },
      description: { vi: 'Mô tả' },
      grammar: [
        {
          id: '02-01',
          title: { vi: 'N1 の N2' },
          pattern: { vi: 'N1 の N2' },
          explanation: { vi: 'Sở hữu' },
          examples: [
            { jp: 'コンピューターの 本[ほん]です。', translation: { vi: 'Là sách về máy tính.' } },
          ],
        },
      ],
    },
  ];

  const questions = generateQuestions(mockLessons, new Map(), ALL.drills.items);
  const cloze = questions.find((q) => q.type === 'cloze');
  assert.ok(cloze);
  assert.equal(cloze.answer, 'の');
  assert.equal(cloze.targetId, 'particle-no');
  assert.ok(Array.isArray(cloze.particleBank));
  assert.equal(cloze.particleBank.length, 6);
  assert.equal(new Set(cloze.particleBank).size, 6);
  assert.ok(cloze.particleBank.includes('の'));
});

test('chỗ trống trợ từ có hai đáp án đúng: gõ đáp án kia vẫn đúng và ô chọn không đưa nó ra làm lựa chọn sai', () => {
  const cloze = (jp: string, answer: string) => {
    clearQuestionsCache();
    const lesson: Lesson = {
      level: 'n5', number: 5, title: { vi: 'Bài' }, description: { vi: 'Mô tả' },
      grammar: [{ id: 'x', title: { vi: 'x' }, pattern: { vi: 'x' }, explanation: { vi: 'x' }, examples: [{ jp, translation: { vi: 'x' } }] }],
    };
    const found = generateQuestions([lesson], new Map(), ALL.drills.items).find((q) => q.type === 'cloze' && q.answer === answer);
    assert.ok(found, jp);
    return found;
  };
  const both: [string, string, string][] = [
    ['京都[きょうと]へ 行[い]きます。', 'へ', 'に'],
    ['お 寺[てら]まで 行[い]きます。', 'まで', 'に'],
    ['角[かど]を 右[みぎ]へ 曲[ま]がって ください。', 'を', 'で'],
    ['友達[ともだち]に 会[あ]います。', 'に', 'と'],
    ['山田[やまだ]さんに 辞書[じしょ]を もらいました。', 'に', 'から'],
    ['日曜日[にちようび]は 働[はたら]きます。', 'は', 'に'],
  ];
  for (const [jp, answer, other] of both) {
    const q = cloze(jp, answer);
    assert.equal(checkTextAnswer(other, q), true, `${jp} ${other}`);
    assert.equal(q.particleBank!.includes(other), false, `${jp} ${other}`);
    assert.equal(q.particleBank!.length, 6, jp);
  }
  for (const [jp, answer, wrong] of [
    ['6時[じ]に 起[お]きます。', 'に', 'で'],
    ['駅[えき]で 新聞[しんぶん]を 買[か]います。', 'で', 'に'],
    ['お花見[はなみ]を ご覧[らん]に なりましたか。', 'に', 'と'],
  ] as const) {
    const q = cloze(jp, answer);
    assert.equal(checkTextAnswer(wrong, q), false, `${jp} ${wrong}`);
  }
  assert.equal(cloze('この 本[ほん]は 私[わたし]のです。', 'は').particleBank!.includes('が'), false);
  assert.equal(cloze('誰[だれ]が 来[き]ましたか。', 'が').particleBank!.includes('は'), true);
});

test('meanings overlap when a gloss repeats, unless one is my family and the other is someone else\'s', () => {
  assert.equal(meaningsOverlap('tôi', 'tôi (trang trọng)'), true);
  assert.equal(meaningsOverlap('ấn, bấm [nút]', 'bấm'), true);
  assert.equal(meaningsOverlap('bố (của mình)', 'bố, bác trai (của người khác)'), false);
  assert.equal(meaningsOverlap('trà, trà xanh', 'trà đạo'), false);
  assert.equal(meaningsOverlap('chỗ này, ở đây (gần người nói)', 'phía này, chỗ này (lịch sự)'), true);
  assert.equal(meaningsOverlap('làm, chơi [thể thao, trò chơi]', 'làm (thân mật hơn する)'), true);
  assert.equal(meaningsOverlap('chú, bác, cậu (của tôi)', 'chú (của mình)'), true);
});

test('vocabulary choices never offer a second right answer when all 50 lessons are in play', () => {
  const vocab = new Map(Array.from({ length: 50 }, (_, i) => {
    const number = i + 1;
    const file = `../data/${number <= 25 ? 'n5' : 'n4'}/vocab/lesson-${String(number).padStart(2, '0')}.json`;
    return [number, (JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')) as { words: VocabWord[] }).words] as const;
  }));
  clearQuestionsCache();
  const questions = generateQuestions([], vocab, []);
  clearQuestionsCache();
  const surface = (word: string) => stripFurigana(cleanDisplayWord(word)).replace(/\s/g, '');
  const words = [...vocab.values()].flat();
  const bySurface = Map.groupBy(words, (w) => surface(w.word));
  let checked = 0;
  for (const q of questions) {
    const wrong = (q.options ?? []).filter((option) => option !== q.answer);
    if (q.id.startsWith('mc-read-')) {
      const readings = bySurface.get(surface(q.explanationJp!))!.map((w) => w.kana);
      assert.deepEqual(wrong.filter((option) => readings.includes(option)), [], q.id);
    } else if (q.id.startsWith('mc-mean-')) {
      const meanings = [q.answer as string, ...bySurface.get(surface(q.prompt))!.map((w) => w.meaning.vi)];
      const conflicts = wrong.filter((option) => meanings.includes(option) || meaningsOverlap(option, q.answer as string));
      assert.deepEqual(conflicts, [], q.id);
    } else if (q.id.startsWith('mc-vi-jp-')) {
      const conflicts = wrong.filter((option) => bySurface.get(surface(option))!.some((w) => w.word === option && meaningsOverlap(w.meaning.vi, q.prompt)));
      assert.deepEqual(conflicts, [], q.id);
    } else continue;
    assert.equal(wrong.length, 3, q.id);
    checked += 1;
  }
  assert.ok(checked > 5000);
});

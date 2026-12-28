import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PRACTICE_DRAFT_KEY,
  PRACTICE_DRAFT_VERSION,
  validatePracticeDraft,
  serializePracticeDraft,
  deserializePracticeDraft,
  savePracticeDraft,
  saveNewSession,
  loadPracticeDraft,
  clearPracticeDraft,
  particleHint,
  shouldSaveDraftOnAnswer,
  shouldAdvanceOnKey,
  draftMatchesMode,
  type PracticeDraft,
} from './practice-draft.ts';
import type { QuestionItem } from '../types/index.ts';

const mockQuestions: QuestionItem[] = [
  {
    id: 'q1',
    type: 'cloze',
    lesson: 1,
    auxiliaryLessons: [1],
    targetId: 't1',
    prompt: 'わたし[わたし]は 学生[がくせい]です',
    answer: 'は',
  },
  {
    id: 'q2',
    type: 'listening',
    lesson: 1,
    auxiliaryLessons: [1],
    targetId: 't2',
    prompt: 'わたしはがくせいです',
    answer: 'わたしはがくせいです',
  },
];

class MockStorage implements Storage {
  private store = new Map<string, string>();
  get length() {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
}

test('saveNewSession: phiên mới mở lại được từ nháp; ghi hỏng thì phiên dở cũ còn nguyên', () => {
  const storage = new MockStorage();
  const config = { mode: 'lesson' as const, lessons: [1], maxLearnedLesson: 1, selectedTypes: ['cloze' as const], questionCount: 10 };
  savePracticeDraft({ version: PRACTICE_DRAFT_VERSION, questions: mockQuestions, currentIndex: 1, results: [], elapsedSec: 9, savedAt: 1 }, storage);
  const old = loadPracticeDraft(storage);

  assert.equal(saveNewSession([], config, storage), false);
  const setItem = storage.setItem;
  storage.setItem = () => { throw new DOMException('hết chỗ', 'QuotaExceededError'); };
  assert.equal(saveNewSession(mockQuestions, config, storage), false);
  assert.deepEqual(loadPracticeDraft(storage), old);

  storage.setItem = setItem;
  assert.equal(saveNewSession(mockQuestions, config, storage), true);
  const saved = loadPracticeDraft(storage)!;
  assert.deepEqual([saved.questions, saved.config, saved.currentIndex, saved.results], [mockQuestions, config, 0, []]);
  assert.ok(saved.sessionId);
});

test('validatePracticeDraft: chấp nhận draft hợp lệ', () => {
  const validDraft: PracticeDraft = {
    version: PRACTICE_DRAFT_VERSION,
    questions: mockQuestions,
    currentIndex: 1,
    results: [
      {
        targetId: 't1',
        targetType: 'vocab',
        isCorrect: true,
        elapsedMs: 2500,
        usedHint: false,
        userAnswer: 'は',
      },
    ],
    elapsedSec: 15,
    savedAt: 1700000000000,
    config: {
      mode: 'lesson',
      lessons: [1],
      maxLearnedLesson: 1,
      selectedTypes: ['cloze', 'listening'],
      questionCount: 2,
    },
  };

  const validated = validatePracticeDraft(validDraft);
  assert.ok(validated !== null);
  assert.equal(validated.version, PRACTICE_DRAFT_VERSION);
  assert.equal(validated.currentIndex, 1);
  assert.equal(validated.questions.length, 2);
  assert.equal(validated.results.length, 1);
  assert.equal(validated.elapsedSec, 15);
  assert.equal(validated.savedAt, 1700000000000);
});

test('validatePracticeDraft: từ chối draft không hợp lệ hoặc khác version', () => {
  assert.equal(validatePracticeDraft(null), null);
  assert.equal(validatePracticeDraft('invalid string'), null);
  assert.equal(validatePracticeDraft(123), null);

  assert.equal(
    validatePracticeDraft({
      version: 99,
      questions: mockQuestions,
      currentIndex: 0,
      results: [],
      elapsedSec: 0,
      savedAt: 1,
    }),
    null,
  );

  assert.equal(
    validatePracticeDraft({
      version: PRACTICE_DRAFT_VERSION,
      questions: [],
      currentIndex: 0,
      results: [],
      elapsedSec: 0,
      savedAt: 1,
    }),
    null,
  );

  assert.equal(
    validatePracticeDraft({
      version: PRACTICE_DRAFT_VERSION,
      questions: [{ id: 'bad' }],
      currentIndex: 0,
      results: [],
      elapsedSec: 0,
      savedAt: 1,
    }),
    null,
  );

  assert.equal(
    validatePracticeDraft({
      version: PRACTICE_DRAFT_VERSION,
      questions: mockQuestions,
      currentIndex: 2,
      results: [],
      elapsedSec: 0,
      savedAt: 1,
    }),
    null,
  );

  assert.equal(
    validatePracticeDraft({
      version: PRACTICE_DRAFT_VERSION,
      questions: mockQuestions,
      currentIndex: -1,
      results: [],
      elapsedSec: 0,
      savedAt: 1,
    }),
    null,
  );
});

test('serialize và deserialize: hoạt động ổn định và chống crash khi dữ liệu hỏng', () => {
  const draft: PracticeDraft = {
    version: PRACTICE_DRAFT_VERSION,
    questions: mockQuestions,
    currentIndex: 0,
    results: [],
    elapsedSec: 5,
    savedAt: 1700000000000,
  };

  const serialized = serializePracticeDraft(draft);
  const deserialized = deserializePracticeDraft(serialized);
  assert.deepEqual(deserialized, draft);

  assert.equal(deserializePracticeDraft('{ bad json'), null);
  assert.equal(deserializePracticeDraft(''), null);
});

test('savePracticeDraft, loadPracticeDraft, clearPracticeDraft với storage', () => {
  const storage = new MockStorage();

  const draft: PracticeDraft = {
    version: PRACTICE_DRAFT_VERSION,
    questions: mockQuestions,
    currentIndex: 0,
    results: [],
    elapsedSec: 8,
    savedAt: 1700000000000,
  };

  const saved = savePracticeDraft(draft, storage);
  assert.equal(saved, true);
  assert.ok(storage.getItem(PRACTICE_DRAFT_KEY) !== null);

  const loaded = loadPracticeDraft(storage);
  assert.deepEqual(loaded, draft);

  const invalidDraft = { ...draft, version: 999 };
  const saveFailed = savePracticeDraft(invalidDraft, storage);
  assert.equal(saveFailed, false);
  assert.deepEqual(loadPracticeDraft(storage), draft);

  clearPracticeDraft(storage);
  assert.equal(loadPracticeDraft(storage), null);
  assert.equal(storage.getItem(PRACTICE_DRAFT_KEY), null);
});

test('particleHint: phát hiện gợi ý trợ từ đúng các cặp và loại bỏ các ca không liên quan', () => {
  const hintWaHa = particleHint('わたしわ', 'わたしは');
  assert.ok(hintWaHa !== null);
  assert.match(hintWaHa, /Trợ từ は đọc là 'wa' nhưng viết は/);

  const hintFurigana = particleHint('わたしわ', '私[わたし]は');
  assert.ok(hintFurigana !== null);
  assert.match(hintFurigana, /Trợ từ は đọc là 'wa' nhưng viết は/);

  const hintRomaji = particleHint('watashiwa', 'わたしは');
  assert.ok(hintRomaji !== null);
  assert.match(hintRomaji, /Trợ từ は đọc là 'wa' nhưng viết は/);

  const hintEHe = particleHint('とうきょうえ', 'とうきょうへ');
  assert.ok(hintEHe !== null);
  assert.match(hintEHe, /Trợ từ へ đọc là 'e' nhưng viết へ/);

  const hintOWo = particleHint('ほんお', 'ほんを');
  assert.ok(hintOWo !== null);
  assert.match(hintOWo, /Trợ từ を đọc là 'o' nhưng viết を/);

  const hintBoth = particleHint('わたしわ ほんお', 'わたしは ほんを');
  assert.ok(hintBoth !== null);
  assert.match(hintBoth, /Trợ từ は/);
  assert.match(hintBoth, /Trợ từ を/);

  assert.equal(particleHint('がくせい', 'せんせい'), null);

  assert.equal(particleHint('わたしは', 'わたしは'), null);
  assert.equal(particleHint('watashiha', 'わたしは'), null);

  assert.equal(particleHint('', 'わたしは'), null);
  assert.equal(particleHint('   ', 'わたしは'), null);

  assert.equal(particleHint('わたし', 'わたしは'), null);
  assert.equal(particleHint('わたしはです', 'わたしは'), null);
});

test('Kịch bản acceptance: 15 câu -> làm 2 câu -> lưu nháp -> khôi phục ở câu 3/15 -> hoàn thành xóa nháp -> tạo nháp làm lại câu sai', () => {
  const storage = new MockStorage();

  const fifteenQuestions: QuestionItem[] = Array.from({ length: 15 }, (_, i) => ({
    id: `q-${i + 1}`,
    type: 'cloze',
    lesson: 1,
    auxiliaryLessons: [1],
    targetId: `t-${i + 1}`,
    prompt: `Câu hỏi ${i + 1}`,
    answer: 'は',
  }));

  const resultsAfterTwo = [
    {
      targetId: 't-1',
      targetType: 'vocab' as const,
      isCorrect: true,
      elapsedMs: 3000,
      usedHint: false,
      userAnswer: 'は',
    },
    {
      targetId: 't-2',
      targetType: 'vocab' as const,
      isCorrect: false,
      elapsedMs: 4000,
      usedHint: false,
      userAnswer: 'わ',
    },
  ];

  const draftToSave: PracticeDraft = {
    version: PRACTICE_DRAFT_VERSION,
    questions: fifteenQuestions,
    currentIndex: 2,
    results: resultsAfterTwo,
    elapsedSec: 25,
    savedAt: 1700000000000,
    config: {
      mode: 'lesson',
      lessons: [1],
      maxLearnedLesson: 1,
      selectedTypes: ['cloze'],
      questionCount: 15,
    },
  };

  savePracticeDraft(draftToSave, storage);

  const resumed = loadPracticeDraft(storage);
  assert.ok(resumed !== null);
  assert.equal(resumed.currentIndex, 2);
  assert.equal(resumed.questions.length, 15);
  assert.equal(resumed.results.length, 2);
  assert.equal(resumed.elapsedSec, 25);
  assert.equal(resumed.results[0]?.isCorrect, true);
  assert.equal(resumed.results[1]?.isCorrect, false);

  clearPracticeDraft(storage);
  assert.equal(loadPracticeDraft(storage), null);

  const wrongQuestions = fifteenQuestions.filter((q) => q.targetId === 't-2');
  assert.equal(wrongQuestions.length, 1);

  const retryDraft: PracticeDraft = {
    version: PRACTICE_DRAFT_VERSION,
    questions: wrongQuestions,
    currentIndex: 0,
    results: [],
    elapsedSec: 0,
    savedAt: 1700000010000,
  };

  savePracticeDraft(retryDraft, storage);
  const loadedRetry = loadPracticeDraft(storage);
  assert.ok(loadedRetry !== null);
  assert.equal(loadedRetry.currentIndex, 0);
  assert.equal(loadedRetry.questions.length, 1);
  assert.equal(loadedRetry.questions[0]?.targetId, 't-2');
});

test('shouldSaveDraftOnAnswer: chỉ lưu nháp khi chưa phải câu cuối cùng', () => {
  assert.equal(shouldSaveDraftOnAnswer(0, 15), true);
  assert.equal(shouldSaveDraftOnAnswer(13, 15), true);

  assert.equal(shouldSaveDraftOnAnswer(14, 15), false);

  assert.equal(shouldSaveDraftOnAnswer(0, 1), false);
});

test('Scenario (c): trả lời câu cuối -> không lưu nháp -> phiên kết thúc sạch', () => {
  const storage = new MockStorage();

  const totalQuestions = 5;
  const lastQuestionIndex = 4;

  const shouldSave = shouldSaveDraftOnAnswer(lastQuestionIndex, totalQuestions);
  assert.equal(shouldSave, false);

  clearPracticeDraft(storage);
  assert.equal(loadPracticeDraft(storage), null);
});


test('shouldAdvanceOnKey: chỉ sang câu khi đã trả lời, chưa kết thúc, không dialog', () => {
  const base = { key: ' ', answered: true, isFinished: false, exitDialogOpen: false };
  assert.equal(shouldAdvanceOnKey(base), true);
  assert.equal(shouldAdvanceOnKey({ ...base, key: 'Enter' }), true);
  assert.equal(shouldAdvanceOnKey({ ...base, key: 'x', code: 'Space' }), true);
  assert.equal(shouldAdvanceOnKey({ ...base, isFinished: true }), false);
  assert.equal(shouldAdvanceOnKey({ ...base, exitDialogOpen: true }), false);
  assert.equal(shouldAdvanceOnKey({ ...base, answered: false }), false);
  assert.equal(shouldAdvanceOnKey({ ...base, targetTag: 'INPUT' }), false);
  assert.equal(shouldAdvanceOnKey({ ...base, targetTag: 'TEXTAREA' }), false);
  assert.equal(shouldAdvanceOnKey({ ...base, key: 'a' }), false);
});

test('draftMatchesMode: nháp ôn (due) không khôi phục được ở route luyện tập và ngược lại', () => {
  const base = { version: PRACTICE_DRAFT_VERSION, questions: [], currentIndex: 0, results: [], elapsedSec: 0, savedAt: 1 };
  const cfg = (mode: 'lesson' | 'due') => ({ mode, lessons: [1], maxLearnedLesson: 1, selectedTypes: ['mc' as const], questionCount: 1 });
  const due = { ...base, config: cfg('due') };
  const lesson = { ...base, config: cfg('lesson') };
  assert.equal(draftMatchesMode(due, 'lesson'), false);
  assert.equal(draftMatchesMode(due, 'due'), true);
  assert.equal(draftMatchesMode(lesson, 'lesson'), true);
  assert.equal(draftMatchesMode(lesson, 'due'), false);
  assert.equal(draftMatchesMode(base, 'lesson'), true);
  assert.equal(draftMatchesMode(null, 'lesson'), false);
});

test('validatePracticeDraft: từ chối câu ghép cặp không có cặp nào', () => {
  const draft = {
    version: PRACTICE_DRAFT_VERSION,
    questions: [{ id: 'm', type: 'matching', lesson: 1, targetId: 'vocab-01-01', prompt: 'x', answer: [], pairs: [] }],
    currentIndex: 0,
    results: [],
  };
  assert.equal(validatePracticeDraft(draft), null);
});

test('shouldAdvanceOnKey: Enter vẫn sang câu khi focus đang ở vùng cuộn của phản hồi (DIV) hay nút Tiếp tục', () => {
  const base = { answered: true, isFinished: false, exitDialogOpen: false, key: 'Enter' };
  assert.equal(shouldAdvanceOnKey({ ...base, targetTag: 'DIV' }), true);
  assert.equal(shouldAdvanceOnKey({ ...base, targetTag: 'BUTTON' }), true);
  assert.equal(shouldAdvanceOnKey({ ...base, targetTag: 'INPUT' }), false);
});

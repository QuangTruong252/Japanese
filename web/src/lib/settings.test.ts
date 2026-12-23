import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  DEFAULT_PRACTICE_PRESET,
  isDefaultPracticePreset,
  loadSettings,
  loadSavedPracticePreset,
  saveSettings,
  getFOUCScriptContent,
} from './settings.ts';
import { LAST_LESSON } from './lesson-range.ts';

test('loadSettings trả về DEFAULT_SETTINGS khi chưa có localStorage', () => {
  const settings = loadSettings();
  assert.deepEqual(settings, DEFAULT_SETTINGS);
  assert.equal(settings.furigana, true);
  assert.equal(settings.furiganaSize, 'normal');
  assert.equal(settings.hideTranslations, false);
  assert.equal(settings.theme, 'system');
  assert.equal(settings.dailyNewLimit, 20);
  assert.equal(settings.reviewBatchSize, 20);
  assert.equal(settings.learnedThroughLesson, 0);
});

test('getFOUCScriptContent sinh chuỗi JavaScript hợp lệ chống FOUC', () => {
  const script = getFOUCScriptContent();
  assert.ok(script.includes('jp:settings'));
  assert.ok(script.includes('hide-furigana'));
  assert.ok(script.includes('furigana-large'));
  assert.ok(script.includes('hide-translations'));
  assert.ok(script.includes('dark'));
});

test('Script chống FOUC áp theme hệ thống tối kể cả khi chưa lưu cài đặt', () => {
  const run = (raw: string | null, systemDark: boolean) => {
    const classes = new Set<string>();
    const env = {
      localStorage: { getItem: () => raw },
      document: { documentElement: { classList: { add: (c: string) => classes.add(c) } } },
      window: { matchMedia: () => ({ matches: systemDark }) },
    };
    new Function('localStorage', 'document', 'window', getFOUCScriptContent())(env.localStorage, env.document, env.window);
    return classes.has('dark');
  };
  assert.equal(run(null, true), true);
  assert.equal(run(null, false), false);
  assert.equal(run(JSON.stringify({ theme: 'light' }), true), false);
  assert.equal(run(JSON.stringify({ theme: 'dark' }), false), true);
  assert.equal(run(JSON.stringify({ theme: 'lạ' }), true), true);
});

test('Theme mặc định là system và chấp nhận light / dark', () => {
  assert.equal(DEFAULT_SETTINGS.theme, 'system');
  const validThemes = ['light', 'dark', 'system'];
  assert.ok(validThemes.includes(DEFAULT_SETTINGS.theme));
});


test('loadSettings kẹp reviewBatchSize và learnedThroughLesson về khoảng hợp lệ', () => {
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  g.window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
  };
  try {
    store.set('jp:settings', JSON.stringify({ reviewBatchSize: 1000, learnedThroughLesson: -3 }));
    let s = loadSettings();
    assert.equal(s.reviewBatchSize, 100);
    assert.equal(s.learnedThroughLesson, 0);
    for (const [saved, kept] of [[LAST_LESSON, LAST_LESSON], [LAST_LESSON + 1, LAST_LESSON]]) {
      store.set('jp:settings', JSON.stringify({ learnedThroughLesson: saved }));
      assert.equal(loadSettings().learnedThroughLesson, kept);
    }
    store.set('jp:settings', JSON.stringify({ reviewBatchSize: 'x', learnedThroughLesson: 9.6 }));
    s = loadSettings();
    assert.equal(s.reviewBatchSize, 20);
    assert.equal(s.learnedThroughLesson, 10);
  } finally {
    delete g.window;
  }
});

test('loadSettings tương thích ngược khi localStorage thiếu practicePreset', () => {
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  g.window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
  };
  try {
    store.set(
      'jp:settings',
      JSON.stringify({
        furigana: false,
        theme: 'dark',
      }),
    );
    const s = loadSettings();
    assert.equal(s.furigana, false);
    assert.equal(s.theme, 'dark');
    assert.deepEqual(s.practicePreset, {
      lessons: [1],
      types: ['mc', 'matching', 'cloze', 'reorder', 'listening'],
      questionCount: 15,
    });
  } finally {
    delete g.window;
  }
});

test('loadSettings nạp và validate practicePreset hợp lệ', () => {
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  g.window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
  };
  try {
    store.set(
      'jp:settings',
      JSON.stringify({
        practicePreset: {
          lessons: [3, 2, 5],
          types: ['matching', 'cloze'],
          questionCount: 10,
        },
      }),
    );
    const s = loadSettings();
    assert.deepEqual(s.practicePreset, {
      lessons: [2, 3, 5],
      types: ['matching', 'cloze'],
      questionCount: 10,
    });
  } finally {
    delete g.window;
  }
});

test('loadSettings loại bỏ bài/type/count không hợp lệ trong practicePreset', () => {
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  g.window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
  };
  try {
    // Giá trị hoàn toàn sai -> về mặc định
    store.set(
      'jp:settings',
      JSON.stringify({
        practicePreset: {
          lessons: [0, LAST_LESSON + 1, -5, 'abc', 3.5],
          types: ['unknown_type', 123],
          questionCount: 99,
        },
      }),
    );
    let s = loadSettings();
    assert.deepEqual(s.practicePreset.lessons, [1]);
    assert.deepEqual(s.practicePreset.types, ['mc', 'matching', 'cloze', 'reorder', 'listening']);
    assert.equal(s.practicePreset.questionCount, 15);

    // Một phần hợp lệ -> lọc phần hợp lệ và giữ count mặc định
    store.set(
      'jp:settings',
      JSON.stringify({
        practicePreset: {
          lessons: [4, 4, 0, 2, 99],
          types: ['mc', 'bogus', 'mc'],
          questionCount: 20,
        },
      }),
    );
    s = loadSettings();
    assert.deepEqual(s.practicePreset.lessons, [2, 4]);
    assert.deepEqual(s.practicePreset.types, ['mc']);
    assert.equal(s.practicePreset.questionCount, 20);
  } finally {
    delete g.window;
  }
});

test('isDefaultPracticePreset nhận diện chính xác preset trùng hoặc khác mặc định', () => {
  assert.equal(isDefaultPracticePreset(DEFAULT_PRACTICE_PRESET), true);
  assert.equal(
    isDefaultPracticePreset({
      lessons: [1],
      types: ['mc', 'matching', 'cloze', 'reorder', 'listening'],
      questionCount: 15,
    }),
    true,
  );
  // Khác bài học
  assert.equal(
    isDefaultPracticePreset({
      lessons: [2],
      types: ['mc', 'matching', 'cloze', 'reorder', 'listening'],
      questionCount: 15,
    }),
    false,
  );
  // Khác dạng bài
  assert.equal(
    isDefaultPracticePreset({
      lessons: [1],
      types: ['mc'],
      questionCount: 15,
    }),
    false,
  );
  // Khác số câu
  assert.equal(
    isDefaultPracticePreset({
      lessons: [1],
      types: ['mc', 'matching', 'cloze', 'reorder', 'listening'],
      questionCount: 20,
    }),
    false,
  );
});

test('loadSavedPracticePreset trả về null khi chưa có hoặc preset không tồn tại, và nạp đúng khi có', () => {
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  g.window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
  };
  try {
    // Chưa có settings trong localStorage -> null
    assert.equal(loadSavedPracticePreset(), null);

    // Settings có nhưng không có trường practicePreset -> null
    store.set('jp:settings', JSON.stringify({ theme: 'dark' }));
    assert.equal(loadSavedPracticePreset(), null);

    // Settings có practicePreset nhưng trùng với mặc định -> null
    store.set(
      'jp:settings',
      JSON.stringify({
        practicePreset: DEFAULT_PRACTICE_PRESET,
      }),
    );
    assert.equal(loadSavedPracticePreset(), null);

    // Có practicePreset đã chỉnh -> trả về preset hợp lệ
    store.set(
      'jp:settings',
      JSON.stringify({
        practicePreset: {
          lessons: [3, 5],
          types: ['cloze'],
          questionCount: 30,
        },
      }),
    );
    assert.deepEqual(loadSavedPracticePreset(), {
      lessons: [3, 5],
      types: ['cloze'],
      questionCount: 30,
    });
  } finally {
    delete g.window;
  }
});

test('hồi quy: saveSettings({theme}) ghi đầy đủ AppSettings nhưng loadSavedPracticePreset trả về null để không che bài đang học', () => {
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  g.window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
  };
  try {
    saveSettings({ theme: 'dark' });
    const raw = store.get('jp:settings');
    assert.ok(raw, 'jp:settings phải tồn tại sau khi saveSettings');
    const parsed = JSON.parse(raw);
    assert.equal(parsed.theme, 'dark');
    assert.ok(parsed.practicePreset !== undefined, 'saveSettings đã ghi cả practicePreset mặc định');

    // Mặc dù practicePreset có trong storage, loadSavedPracticePreset phải trả về null
    assert.equal(loadSavedPracticePreset(), null);
  } finally {
    delete g.window;
  }
});

test('loadSettings chỉ nhận vocabView là list, grid hoặc table, còn lại về list', () => {
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  g.window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
  };
  try {
    assert.equal(DEFAULT_SETTINGS.vocabView, 'list');
    store.set('jp:settings', JSON.stringify({ vocabView: 'grid' }));
    assert.equal(loadSettings().vocabView, 'grid');
    store.set('jp:settings', JSON.stringify({ vocabView: 'table' }));
    assert.equal(loadSettings().vocabView, 'table');
    store.set('jp:settings', JSON.stringify({ vocabView: 'list' }));
    assert.equal(loadSettings().vocabView, 'list');
    store.set('jp:settings', JSON.stringify({ vocabView: 'cards' }));
    assert.equal(loadSettings().vocabView, 'list');
    store.set('jp:settings', JSON.stringify({ theme: 'dark' }));
    assert.equal(loadSettings().vocabView, 'list');
  } finally {
    delete g.window;
  }
});

test('showPitchAccent mặc định tắt và parse an toàn khi thiếu hoặc sai kiểu', () => {
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  g.window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } };
  try {
    assert.equal(DEFAULT_SETTINGS.showPitchAccent, false);
    store.set('jp:settings', JSON.stringify({ theme: 'dark' }));
    assert.equal(loadSettings().showPitchAccent, false);
    store.set('jp:settings', JSON.stringify({ showPitchAccent: 'yes' }));
    assert.equal(loadSettings().showPitchAccent, false);
    store.set('jp:settings', JSON.stringify({ showPitchAccent: true }));
    assert.equal(loadSettings().showPitchAccent, true);
  } finally {
    delete g.window;
  }
});

test('kanjiReadingQuestions mặc định tắt, cài đặt cũ không có trường vẫn parse an toàn', () => {
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  g.window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } };
  try {
    assert.equal(DEFAULT_SETTINGS.kanjiReadingQuestions, false);
    store.set('jp:settings', JSON.stringify({ theme: 'dark', vocabView: 'grid' }));
    assert.equal(loadSettings().kanjiReadingQuestions, false);
    store.set('jp:settings', JSON.stringify({ kanjiReadingQuestions: 'yes' }));
    assert.equal(loadSettings().kanjiReadingQuestions, false);
    store.set('jp:settings', JSON.stringify({ kanjiReadingQuestions: true }));
    assert.equal(loadSettings().kanjiReadingQuestions, true);
  } finally {
    delete g.window;
  }
});

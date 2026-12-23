import type { ExerciseType } from '../types/index.ts';
import { isLessonNumber, LAST_LESSON } from './lesson-range.ts';

export interface PracticePreset {
  lessons: number[];
  types: ExerciseType[];
  questionCount: number;
}

export interface AppSettings {
  furigana: boolean;
  furiganaSize: 'normal' | 'large';
  hideTranslations: boolean;
  theme: 'light' | 'dark' | 'system';
  soundVolume: number;
  dailyNewLimit: number;
  /** Số mục tối đa của một phiên ôn. */
  reviewBatchSize: number;
  /** "Đã học đến bài N" do người học khai báo; 0 = chưa khai báo. */
  learnedThroughLesson: number;
  /** Cấu hình mặc định/lưu tạm thời của màn Luyện tập. */
  practicePreset: PracticePreset;
  /** Cách xem danh sách từ vựng trong trang bài; riêng từng máy. */
  vocabView: 'list' | 'grid' | 'table';
  /** Hiển thị đường ngữ điệu (pitch accent) trên kana khi xem từ vựng/flashcard. */
  showPitchAccent: boolean;
  /** Câu "chọn cách đọc kanji" (từ vựng và số/giờ/giá); tắt cho người chưa học kanji. */
  kanjiReadingQuestions: boolean;
}

export const SETTINGS_STORAGE_KEY = 'jp:settings';

export const VALID_PRACTICE_EXERCISE_TYPES: ExerciseType[] = [
  'mc',
  'matching',
  'cloze',
  'reorder',
  'listening',
];

export const VALID_PRACTICE_QUESTION_COUNTS = [10, 15, 20, 30] as const;

export const DEFAULT_PRACTICE_PRESET: PracticePreset = {
  lessons: [1],
  types: ['mc', 'matching', 'cloze', 'reorder', 'listening'],
  questionCount: 15,
};

export const DEFAULT_SETTINGS: AppSettings = {
  furigana: true,
  furiganaSize: 'normal',
  hideTranslations: false,
  theme: 'system',
  soundVolume: 1.0,
  dailyNewLimit: 20,
  reviewBatchSize: 20,
  learnedThroughLesson: 0,
  practicePreset: DEFAULT_PRACTICE_PRESET,
  vocabView: 'list',
  showPitchAccent: false,
  kanjiReadingQuestions: false,
};

const clampInt = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value)))
    : fallback;

export const validatePracticePreset = (raw: unknown): PracticePreset => {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PRACTICE_PRESET, lessons: [...DEFAULT_PRACTICE_PRESET.lessons], types: [...DEFAULT_PRACTICE_PRESET.types] };
  }
  const obj = raw as Record<string, unknown>;

  let lessons: number[] = [...DEFAULT_PRACTICE_PRESET.lessons];
  if (Array.isArray(obj.lessons)) {
    const validLessons = obj.lessons.filter(
      isLessonNumber,
    );
    const unique = [...new Set(validLessons)].sort((a, b) => a - b);
    if (unique.length > 0) {
      lessons = unique;
    }
  }

  let types: ExerciseType[] = [...DEFAULT_PRACTICE_PRESET.types];
  if (Array.isArray(obj.types)) {
    const validTypes = obj.types.filter((t): t is ExerciseType =>
      typeof t === 'string' && VALID_PRACTICE_EXERCISE_TYPES.includes(t as ExerciseType),
    );
    const unique = [...new Set(validTypes)];
    if (unique.length > 0) {
      types = unique;
    }
  }

  let questionCount: number = DEFAULT_PRACTICE_PRESET.questionCount;
  if (
    typeof obj.questionCount === 'number' &&
    VALID_PRACTICE_QUESTION_COUNTS.includes(obj.questionCount as 10 | 15 | 20 | 30)
  ) {
    questionCount = obj.questionCount;
  }

  return { lessons, types, questionCount };
};

export const loadSettings = (): AppSettings => {
  if (typeof window === 'undefined' || !window.localStorage) {
    return DEFAULT_SETTINGS;
  }

  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      furigana: typeof parsed.furigana === 'boolean' ? parsed.furigana : DEFAULT_SETTINGS.furigana,
      furiganaSize: parsed.furiganaSize === 'large' ? 'large' : 'normal',
      hideTranslations:
        typeof parsed.hideTranslations === 'boolean'
          ? parsed.hideTranslations
          : DEFAULT_SETTINGS.hideTranslations,
      theme: ['light', 'dark', 'system'].includes(parsed.theme)
        ? parsed.theme
        : DEFAULT_SETTINGS.theme,
      soundVolume:
        typeof parsed.soundVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.soundVolume))
          : DEFAULT_SETTINGS.soundVolume,
      dailyNewLimit:
        typeof parsed.dailyNewLimit === 'number'
          ? Math.max(1, Math.min(100, parsed.dailyNewLimit))
          : DEFAULT_SETTINGS.dailyNewLimit,
      reviewBatchSize: clampInt(parsed.reviewBatchSize, 5, 100, DEFAULT_SETTINGS.reviewBatchSize),
      learnedThroughLesson: clampInt(parsed.learnedThroughLesson, 0, LAST_LESSON, 0),
      practicePreset: validatePracticePreset(parsed.practicePreset),
      vocabView: parsed.vocabView === 'grid' || parsed.vocabView === 'table' ? parsed.vocabView : 'list',
      showPitchAccent: typeof parsed.showPitchAccent === 'boolean' ? parsed.showPitchAccent : DEFAULT_SETTINGS.showPitchAccent,
      kanjiReadingQuestions: parsed.kanjiReadingQuestions === true,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
};

/**
 * Kiểm tra xem một practicePreset có trùng với cấu hình mặc định ban đầu hay không.
 */
export const isDefaultPracticePreset = (preset: PracticePreset): boolean => {
  if (preset.questionCount !== DEFAULT_PRACTICE_PRESET.questionCount) {
    return false;
  }
  if (
    preset.lessons.length !== DEFAULT_PRACTICE_PRESET.lessons.length ||
    preset.lessons[0] !== DEFAULT_PRACTICE_PRESET.lessons[0]
  ) {
    return false;
  }
  if (preset.types.length !== DEFAULT_PRACTICE_PRESET.types.length) {
    return false;
  }
  const defaultTypes = new Set(DEFAULT_PRACTICE_PRESET.types);
  return preset.types.every((t) => defaultTypes.has(t));
};

/**
 * Đọc practicePreset đã được lưu thật sự trong localStorage.
 * Trả về null nếu người học chưa từng tùy chỉnh hoặc localStorage rỗng,
 * hoặc preset trùng giá trị mặc định DEFAULT_SETTINGS.practicePreset (chưa có preset hữu ích).
 */
export const loadSavedPracticePreset = (): PracticePreset | null => {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.practicePreset === undefined) {
      return null;
    }
    const validated = validatePracticePreset(parsed.practicePreset);
    if (isDefaultPracticePreset(validated)) {
      return null;
    }
    return validated;
  } catch {
    return null;
  }
};

type SettingsListener = () => void;
const listeners = new Set<SettingsListener>();

export const subscribeSettings = (listener: SettingsListener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

let cachedSettings: AppSettings | null = null;
let lastRawSettings: string | null = null;

export const getSettingsSnapshot = (): AppSettings => {
  if (typeof window === 'undefined' || !window.localStorage) {
    return DEFAULT_SETTINGS;
  }
  const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
  if (raw === lastRawSettings && cachedSettings !== null) {
    return cachedSettings;
  }
  lastRawSettings = raw;
  cachedSettings = loadSettings();
  return cachedSettings;
};

export const saveSettings = (partial: Partial<AppSettings>): AppSettings => {
  const current = loadSettings();
  const next: AppSettings = { ...current, ...partial };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      applySettingsToDOM(next);
    } catch {
      // Bỏ qua lỗi quota storage nếu có
    }
  }
  lastRawSettings = typeof window !== 'undefined' ? window.localStorage.getItem(SETTINGS_STORAGE_KEY) : null;
  cachedSettings = next;
  listeners.forEach((fn) => fn());
  return next;
};

export const applySettingsToDOM = (settings: AppSettings): void => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  // Furigana visibility
  if (!settings.furigana) {
    root.classList.add('hide-furigana');
  } else {
    root.classList.remove('hide-furigana');
  }

  // Furigana size
  if (settings.furiganaSize === 'large') {
    root.classList.add('furigana-large');
  } else {
    root.classList.remove('furigana-large');
  }

  // Translations visibility (Study mode)
  if (settings.hideTranslations) {
    root.classList.add('hide-translations');
  } else {
    root.classList.remove('hide-translations');
  }

  // Theme
  const isDark =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  if (isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
};

export const getFOUCScriptContent = (): string => {
  return `(function() {
    try {
      var raw = localStorage.getItem('jp:settings');
      var s = raw ? JSON.parse(raw) : {};
      var cl = document.documentElement.classList;
      if (s.furigana === false) cl.add('hide-furigana');
      if (s.furiganaSize === 'large') cl.add('furigana-large');
      if (s.hideTranslations === true) cl.add('hide-translations');
      // Chưa lưu hoặc giá trị lạ → mặc định "system", giống loadSettings.
      var theme = s.theme === 'light' || s.theme === 'dark' ? s.theme : 'system';
      if (theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        cl.add('dark');
      }
    } catch (e) {}
  })();`;
};

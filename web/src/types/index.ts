import type { Card } from 'ts-fsrs';

export type TargetType = 'vocab' | 'grammar' | 'kanji' | 'particle' | 'listening';

export type ExerciseType = 'mc' | 'matching' | 'cloze' | 'reorder' | 'listening';

export interface LocalizedText {
  vi: string;
  en?: string;
}

export interface IllustrationAsset {
  src: string;
  width: number;
  height: number;
  alt: LocalizedText;
}

/** Một phần của câu ví dụ thuộc mẫu ngữ pháp, để tô màu và gạch chân. */
export interface GrammarMark {
  /** Chuỗi con nguyên văn của `jp` (giữ cả ngoặc furigana) */
  text: string;
  /** Phần tử của `GrammarPoint.slots`; bỏ trống = phần cố định của mẫu */
  slot?: string;
}

export interface ExampleSentence {
  jp: string; // Furigana bracket notation: "私[わたし]は 学生[がくせい]です"
  kana?: string; // Cách đọc câu để phát âm và hiển thị dưới ví dụ
  translation: LocalizedText;
  note?: LocalizedText;
  audioKey?: string;
  marks?: GrammarMark[];
}

export interface GrammarTable {
  headers: string[];
  /** `label` là hàng nhãn trải hết bảng (vd "Động từ"); bỏ trống khi bảng chỉ có một nhóm */
  groups: { label?: string; rows: string[][] }[];
}

/** Chữ trong đây là tiếng Việt lẫn tiếng Nhật có furigana; `*…*` đánh dấu phần cần để ý trong cụm tiếng Nhật. */
export interface GrammarGuideData {
  formulas: string[];
  table?: GrammarTable;
  /** Mỗi ý một câu ngắn; ví dụ kèm bản dịch hiện ở dòng riêng, không chen vào giữa câu giải thích */
  usage: {
    text: string;
    /** Cặp nói đúng và lỗi hay gặp, hiện thành hai dòng */
    compare?: { right: string; wrong: string };
    example?: { jp: string; vi: string };
  }[];
}

export interface GrammarPoint {
  id: string;
  title: LocalizedText;
  pattern: LocalizedText;
  /** Ô biến của `pattern.vi` theo thứ tự xuất hiện, vd ["N1", "N2"] */
  slots?: string[];
  explanation: LocalizedText;
  /** Giải thích chia phần. Có thì `explanation` chỉ còn là câu ý nghĩa; không có thì hiện `explanation` như cũ. */
  guide?: GrammarGuideData;
  sourceRef?: string;
  examples: ExampleSentence[];
  illustration?: IllustrationAsset;
  illustrationCaption?: LocalizedText;
}

export interface DialogueRole {
  id: string;
  /** Cú pháp furigana: "マイ", "田中[たなか]" */
  name: string;
}

export interface DialogueLine extends ExampleSentence {
  /** DialogueRole.id */
  speaker: string;
  /** Từ vựng (thường là câu giao tiếp) mà câu này dùng, để trang từ vựng trỏ tới đúng câu. */
  vocabIds?: string[];
  /** Id điểm ngữ pháp cùng bài mà câu này dùng rõ ràng */
  grammarIds?: string[];
}

export interface Dialogue {
  /** `l<số bài 2 chữ số>-<slug>`, ví dụ `l01-hajimemashite` */
  id: string;
  title: LocalizedText;
  /** Từ 2 vai trở lên */
  roles: DialogueRole[];
  lines: DialogueLine[];
  illustration?: IllustrationAsset;
}

export interface VerbForms {
  dictionary: string;
  dictionaryKana: string;
  masu: string;
  masuKana: string;
  te?: string;
  teKana?: string;
  nai?: string;
  naiKana?: string;
  ta?: string;
  taKana?: string;
}

export interface VocabWord {
  id: string;
  lesson: number;
  word: string;
  kana: string;
  romaji?: string;
  meaning: LocalizedText;
  example?: ExampleSentence;
  type:
    | 'noun' | 'pronoun' | 'verb-godan' | 'verb-ichidan' | 'verb-irregular'
    | 'adjective-i' | 'adjective-na' | 'adverb' | 'particle' | 'expression'
    | 'interrogative' | 'counter' | 'number' | 'conjunction';
  verbGroup?: 1 | 2 | 3;
  verbForms?: VerbForms;
  kanjiIds?: string[];
  audioKey?: string;
  /** Âm Hán Việt của từ (viết hoa, vd "DU", "KẾT HÔN"). */
  hanviet?: string;
  /** Vị trí hạ giọng theo mora cho `kana` chính (0 = Heiban, k >= 1 = hạ sau mora k). */
  pitch?: number[];
  /** Trọng âm thể ～ます khi khác quy tắc mặc định (số mora - 1). */
  masuPitch?: number[];
  notes?: LocalizedText;
  illustration?: IllustrationAsset;
}

export interface Lesson {
  level: 'n5' | 'n4';
  number: number;
  title: LocalizedText;
  jpTitle?: string;
  description: LocalizedText;
  /** Tùy chọn; không điền số trang phỏng đoán. */
  sourceRef?: { book: string; pages: string };
  /** Mặc định 'unverified' khi vắng mặt. */
  verification?: 'verified' | 'unverified';
  grammar: GrammarPoint[];
  dialogues?: Dialogue[];
  references?: string[];
  cover?: IllustrationAsset;
}

/** Một cặp của dạng `matching`. Mỗi cặp có lịch ôn riêng. */
export interface MatchingPair {
  targetId: string;
  jp: string;
  vi: string;
}

/** Một chỗ trống trong câu điền nhiều chỗ trống (gắn thẻ câu hỏi với nhiều lựa chọn/mục tiêu). */
export interface FillBlankSlot {
  index: number;
  targetId: string;
  choices: string[];
  answer: string;
  accept?: string[];
}

/** Thông tin thể cần chia cho câu luyện chia động từ/tính từ. */
export interface ConjugationMeta {
  formLabel: string;
  baseReading?: string;
  groupLabel?: string;
}

export interface QuestionItem {
  id: string;
  type: ExerciseType;
  lesson: number;
  auxiliaryLessons: number[];
  audioKey?: string;
  targetId: string;
  prompt: string;
  /**
   * Đề dạng hội thoại: mỗi dòng một người nói. `jp` giữ cú pháp furigana và `＿＿＿` ở chỗ trống;
   * câu có trường này vẽ avatar + tên vai, `prompt` vẫn là chữ thường (các dòng nối bằng xuống dòng) cho chỗ chỉ cần văn bản.
   */
  promptLines?: { speaker: string; jp: string }[];
  situationVi?: string;
  context?: string;
  options?: string[];
  answer: string | string[];
  acceptedVariants?: string[];
  explanationVi?: string;
  explanationJp?: string;
  /** Bắt buộc khi type === 'matching'; chấm và ghi review đọc trường này, không đọc targetId. */
  pairs?: MatchingPair[];
  blanks?: FillBlankSlot[];
  particleBank?: string[];
  conjugationMeta?: ConjugationMeta;
}

/** Kết quả một lượt trả lời. Dạng matching trả nhiều phần tử, bốn dạng còn lại trả một. */
export interface AnswerResult {
  targetId: string;
  targetType: TargetType;
  isCorrect: boolean;
  elapsedMs: number;
  usedHint: boolean;
    /** Lưu cùng snapshot câu hỏi trong lịch sử trả lời cục bộ. */
  userAnswer?: string;
  /** Câu sinh ra kết quả; cùng một từ có thể xuất hiện ở nhiều câu trong một phiên. Chỉ để hiển thị. */
  questionId?: string;
  /** Chỉ dạng ghép cặp, ở cặp bị chấm sai: cặp nào sai và đã ghép nhầm với ô nào (chỉ số trong `pairs`). */
  mistakes?: MatchingMistake[];
}

/**
 * Một cặp ghép sai. `pairIndex` là cặp của từ (cột trái) bị gán nhầm nghĩa, dù người học chạm cột nào trước;
 * `wrongWith` là chỉ số các cặp mà nghĩa/câu đáp (cột phải) đã bị gán nhầm cho từ đó.
 */
export interface MatchingMistake {
  pairIndex: number;
  wrongWith: number[];
}

/** Một trong 8 phần luyện kỹ năng của màn Bài tập bài N. */
export type PracticeLessonSetPart =
  | 'vocab'
  | 'particles'
  | 'conjugation'
  | 'grammar'
  | 'dictation'
  | 'comprehension'
  | 'translation'
  | 'reading';

/** Một phần của màn Bài tập bài N (gồm 8 phần luyện và phần Kiểm tra chốt bài); gắn vào phiên để biết phần nào đã làm. */
export type LessonSetPart = PracticeLessonSetPart | 'checkpoint';

export type BookmarkKind = 'vocab' | 'grammar' | 'kanji' | 'sentence';

export interface BookmarkItem {
  id: string;
  kind: BookmarkKind;
  targetId: string;
  lesson: number;
  createdAt: string;
}

export interface LessonSetRef {
  lesson: number;
  part: LessonSetPart;
}

/** Kết quả phiên hoàn thành gần nhất của một phần; đồng bộ giữa các máy thay cho từng phiên. */
export interface LessonSetResult extends LessonSetRef {
  sessionId: string;
  correct: number;
  total: number;
  completedAt: string;
}

export interface PracticeConfig {
  /** `tuan-0-test`: bài kiểm tra Tuần 0 (chấm cuối phiên); `tuan-0`: việc luyện của Tuần 0. Cả hai quay về Tuần 0. */
  source?: 'weak-points' | 'tuan-0' | 'tuan-0-test';
  lessonSet?: LessonSetRef;
  mode: 'lesson' | 'due';
  lessons: number[];
  maxLearnedLesson: number;
  selectedTypes: ExerciseType[];
  questionCount: number;
  /** Ghi đè cài đặt `kanjiReadingQuestions`; bỏ trống thì theo cài đặt. */
  kanjiReading?: boolean;
}

export interface ReviewItem {
  targetId: string;
  targetType: TargetType;
  lesson: number;
  incorrectCount: number;
  correctCount: number;
  lastFailedAt?: string;
  dueAt: Date;
  fsrsCard: Card;
  updatedAt: string;
  /** Lần đầu mục tiêu vào lịch ôn — dùng để đếm mục mới trong ngày. */
  createdAt: string;
  /** Tối đa 5 mẫu thời gian trả lời ĐÚNG gần nhất, để suy median. */
  recentElapsedMs: number[];
}

/** Thẻ viết chữ có lịch FSRS riêng, không nằm trong reviewItems. */
export interface WritingCard {
  char: string;
  fsrsCard: Card;
  dueAt: Date;
  correctCount: number;
  incorrectCount: number;
  lastFailedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PracticeSession {
  id: string;
  lessonSet?: LessonSetRef;
  selectedLessons: number[];
  exerciseTypes: ExerciseType[];
  totalQuestions: number;
  correctCount: number;
  accuracyRate: number;
  durationSeconds: number;
  createdAt: string;
}

export interface AudioFileRecord {
  id: string;
  lesson: number;
  type: string;
  blob: Blob;
  size: number;
  sha256: string;
}

export interface PendingSyncRecord {
  id: string;
  payload: unknown;
  createdAt: number;
}

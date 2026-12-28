import * as wanakana from 'wanakana';
import { stripFurigana } from './japanese.ts';
import { normalizeSearchText } from './search-text.ts';
import { getAllKanji, getAllVerbs, getAllReferenceDocs } from './lookup.ts';
import { loadLesson, loadVocab } from './lessons.ts';
import { AUDIO_IMPORT_ENABLED } from './features.ts';
import { AVAILABLE_LESSONS, LAST_LESSON } from './lesson-range.ts';

export { normalizeSearchText };

export type SearchKind = 'feature' | 'vocab' | 'grammar' | 'kanji' | 'verb' | 'table' | 'lesson';

export interface SearchEntry {
  id: string;
  kind: SearchKind;
  label: string;
  sublabel: string;
  keys: string[];
  lesson?: number;
  badge?: string;
  href: string;
}

const KIND_ORDER: readonly SearchKind[] = [
  'feature',
  'vocab',
  'grammar',
  'kanji',
  'verb',
  'table',
  'lesson',
];

const MAX_PER_GROUP: Record<SearchKind, number> = {
  feature: 4,
  vocab: 5,
  grammar: 5,
  kanji: 5,
  verb: 5,
  table: 5,
  lesson: 5,
};

let cachedSearchIndex: SearchEntry[] | null = null;

export function getCachedSearchIndex(): SearchEntry[] | null {
  return cachedSearchIndex;
}

export function getFeatureEntries(): SearchEntry[] {
  const rawFeatures: Array<{
    id: string;
    label: string;
    sublabel: string;
    badge: string;
    href: string;
    aliases: string[];
  }> = [
    {
      id: 'feature-tra-cuu',
      label: 'Tra cứu',
      sublabel: 'Trung tâm tra cứu: Kana, Kanji, Động từ, Bảng tham chiếu',
      badge: 'Tính năng',
      href: '/hoc/tra-cuu',
      aliases: ['tra cuu', 'tra tu', 'lookup', 'hub tra cuu', 'tu dien'],
    },
    {
      id: 'feature-kana',
      label: 'Bảng chữ Kana',
      sublabel: 'Bảng chữ cái Hiragana & Katakana · 46 âm cơ bản',
      badge: 'Tra cứu',
      href: '/hoc/tra-cuu/kana',
      aliases: ['kana', 'bang chu kana', 'bang chu cai', 'hiragana', 'katakana', 'chu cai', 'bang kana'],
    },
    {
      id: 'feature-kanji',
      label: 'Tra cứu Kanji',
      sublabel: 'Chữ Kanji theo bài kèm âm On, Kun, số nét và từ ghép',
      badge: 'Tra cứu',
      href: '/hoc/tra-cuu/kanji',
      aliases: ['kanji', 'tra cuu kanji', 'chu han', 'han tu', 'bang kanji'],
    },
    {
      id: 'feature-dong-tu',
      label: 'Tra cứu Động từ',
      sublabel: 'Động từ theo bài · 5 thể chia: ます, て, từ điển, ない, た',
      badge: 'Tra cứu',
      href: '/hoc/tra-cuu/dong-tu',
      aliases: ['dong tu', 'tra cuu dong tu', 'bang dong tu', 'verbs', 'the dong tu', 'chia dong tu'],
    },
    {
      id: 'feature-bang',
      label: 'Bảng tham chiếu',
      sublabel: '10 bảng tra cứu nhanh chuyên đề ngữ pháp và từ vựng N5',
      badge: 'Tra cứu',
      href: '/hoc/tra-cuu/bang',
      aliases: ['bang tham chieu', 'tham chieu', 'bang tra cuu', 'reference', '10 bang tham chieu'],
    },
    {
      id: 'feature-thong-ke',
      label: 'Thống kê',
      sublabel: 'Tiến độ học, tỷ lệ đúng, lịch học và phân bố SRS',
      badge: 'Tính năng',
      href: '/ca-nhan/thong-ke',
      aliases: ['thong ke', 'tien do', 'stats', 'statistics', 'bieu do', 'ti le dung'],
    },
    {
      id: 'feature-hoc',
      label: 'Học bài',
      sublabel: `Danh sách ${LAST_LESSON} bài học Minna no Nihongo`,
      badge: 'Tính năng',
      href: '/hoc',
      aliases: ['hoc', 'hoc bai', 'bai hoc', 'danh sach bai', 'lessons'],
    },
    {
      id: 'feature-luyen-viet',
      label: 'Luyện viết',
      sublabel: 'Tập viết Hiragana, Katakana và kanji N5 bằng ngón tay theo thứ tự nét',
      badge: 'Tính năng',
      href: '/luyen-viet',
      aliases: ['luyen viet', 'tap viet', 'viet chu', 'viet kanji', 'thu tu net', 'stroke order'],
    },
    {
      id: 'feature-luyen-tap',
      label: 'Luyện tập',
      sublabel: 'Bài tập, nghe chép, luyện viết và hội thoại theo bài',
      badge: 'Tính năng',
      href: '/luyen-tap',
      aliases: ['luyen tap', 'practice', 'cach luyen'],
    },
    {
      id: 'feature-bai-tap',
      label: 'Bài tập',
      sublabel: 'Chọn bài, dạng câu hỏi và số câu',
      badge: 'Luyện tập',
      href: '/luyen-tap/bai-tap',
      aliases: ['bai tap', 'lam bai', 'trac nghiem', 'dien tu', 'ghep cap', 'sap xep', 'nghe chon dap an'],
    },
    {
      id: 'feature-nghe-moi-ngay',
      label: 'Nghe mỗi ngày',
      sublabel: 'Nghe câu và gõ lại tiếng Nhật trong phạm vi đã học',
      badge: 'Luyện tập',
      href: '/nghe-moi-ngay',
      aliases: ['nghe moi ngay', 'nghe', 'nghe chep', 'chep chinh ta', 'dictation', 'daily dictation'],
    },
    {
      id: 'feature-hoi-thoai',
      label: 'Hội thoại',
      sublabel: 'Chọn bài để đọc hội thoại và đóng vai',
      badge: 'Học bài',
      href: '/luyen-tap/hoi-thoai',
      aliases: ['hoi thoai', 'dong vai', 'kaiwa', 'roleplay'],
    },
    {
      id: 'feature-on-tap',
      label: 'Ôn tập',
      sublabel: 'Ôn tập các mục đến hạn theo thuật toán ngắt quãng FSRS',
      badge: 'Tính năng',
      href: '/on-tap',
      aliases: ['on tap', 'on bai', 'review', 'fsrs', 'den han'],
    },
    {
      id: 'feature-diem-yeu',
      label: 'Điểm yếu',
      sublabel: 'Danh sách các mục ghi nhớ kém hoặc hay trả lời sai',
      badge: 'Tính năng',
      href: '/on-tap/diem-yeu',
      aliases: ['diem yeu', 'cau hay sai', 'muc hay sai', 'weak points'],
    },
    {
      id: 'feature-cai-dat',
      label: 'Cài đặt',
      sublabel: 'Cài đặt giao diện, âm thanh, sao lưu và đồng bộ dữ liệu',
      badge: 'Tính năng',
      href: '/cai-dat',
      aliases: ['cai dat', 'thiet lap', 'settings', 'sao luu', 'dong bo'],
    },
    ...(AUDIO_IMPORT_ENABLED
      ? [
          {
            id: 'feature-audio',
            label: 'Audio CD',
            sublabel: 'Nạp âm thanh bài học từ file ZIP đĩa CD Minna no Nihongo',
            badge: 'Tính năng',
            href: '/cai-dat/audio',
            aliases: ['audio', 'audio cd', 'am thanh', 'audio zip', 'nap audio'],
          },
        ]
      : []),
  ];

  return rawFeatures.map((f) => {
    const keySet = new Set<string>();
    keySet.add(normalizeSearchText(f.label));
    keySet.add(f.label.toLowerCase());
    for (const a of f.aliases) {
      keySet.add(normalizeSearchText(a));
      keySet.add(a.toLowerCase());
    }
    return {
      id: f.id,
      kind: 'feature' as const,
      label: f.label,
      sublabel: f.sublabel,
      badge: f.badge,
      href: f.href,
      keys: Array.from(keySet).filter(Boolean),
    };
  });
}

function senseKeys(meaning: string): string[] {
  const senses = meaning.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  return senses.length > 1 ? senses.flatMap((s) => [s.toLowerCase(), normalizeSearchText(s)]) : [];
}

export async function buildSearchIndex(): Promise<SearchEntry[]> {
  if (cachedSearchIndex) {
    return cachedSearchIndex;
  }

  const entries: SearchEntry[] = [];

  entries.push(...getFeatureEntries());

  const lessonPromises = AVAILABLE_LESSONS.map(async (n) => {
    const [lesson, vocabList] = await Promise.all([loadLesson(n), loadVocab(n)]);
    return { lesson, vocabList };
  });

  const allLessonsData = await Promise.all(lessonPromises);

  for (const { lesson, vocabList } of allLessonsData) {
    const lessonNum = lesson.number;

    entries.push({
      id: `lesson-${lessonNum}`,
      kind: 'lesson',
      label: `Bài ${lessonNum} — ${lesson.title.vi}`,
      sublabel: lesson.description.vi,
      lesson: lessonNum,
      badge: `Bài ${lessonNum}`,
      href: `/hoc/${lessonNum}`,
      keys: [
        `bai ${lessonNum}`,
        `bai ${lessonNum} ${normalizeSearchText(lesson.title.vi)}`,
        normalizeSearchText(lesson.title.vi),
        lesson.title.vi.toLowerCase(),
      ],
    });

    for (const w of vocabList) {
      const plainWord = stripFurigana(w.word);
      const romaji = wanakana.toRomaji(w.kana);
      const viNorm = normalizeSearchText(w.meaning.vi);

      const keys = [
        plainWord.toLowerCase(),
        w.kana.toLowerCase(),
        romaji.toLowerCase(),
        viNorm,
        w.meaning.vi.toLowerCase(),
        ...senseKeys(w.meaning.vi),
      ];

      if (w.verbForms) {
        const plainMasu = stripFurigana(w.verbForms.masu);
        const masuRomaji = wanakana.toRomaji(w.verbForms.masuKana);
        keys.push(
          plainMasu.toLowerCase(),
          w.verbForms.masuKana.toLowerCase(),
          masuRomaji.toLowerCase()
        );
      }

      const sublabel = w.verbForms
        ? `${w.meaning.vi} · Masu: ${stripFurigana(w.verbForms.masu)}`
        : w.meaning.vi;

      entries.push({
        id: `vocab-${String(lessonNum).padStart(2, '0')}-${w.id}`,
        kind: 'vocab',
        label: w.word,
        sublabel,
        lesson: lessonNum,
        badge: w.verbGroup ? `Bài ${lessonNum} · Nhóm ${w.verbGroup}` : `Bài ${lessonNum}`,
        href: `/hoc/${lessonNum}#vocab-${w.id}`,
        keys,
      });
    }

    for (const g of lesson.grammar) {
      const patternPlain = stripFurigana(g.pattern.vi);
      const titleNorm = normalizeSearchText(g.title.vi);
      const patternNorm = normalizeSearchText(patternPlain);

      entries.push({
        id: `grammar-${String(lessonNum).padStart(2, '0')}-${g.id}`,
        kind: 'grammar',
        label: g.pattern.vi,
        sublabel: g.title.vi,
        lesson: lessonNum,
        badge: `Bài ${lessonNum}`,
        href: `/hoc/${lessonNum}/ngu-phap/${g.id}`,
        keys: [
          titleNorm,
          g.title.vi.toLowerCase(),
          patternPlain.toLowerCase(),
          patternNorm,
          normalizeSearchText(g.explanation.vi),
          stripFurigana(g.explanation.vi).toLowerCase(),
        ],
      });
    }
  }

  const allKanji = getAllKanji();
  for (const k of allKanji) {
    const viMeanings = k.meanings.vi;
    const viNorms = viMeanings.map((m) => normalizeSearchText(m));
    const onyomiHira = k.onyomi.map((o) => wanakana.toHiragana(o));
    const kunyomiRomaji = k.kunyomi.map((r) => wanakana.toRomaji(r));
    const onyomiRomaji = k.onyomi.map((r) => wanakana.toRomaji(r));

    entries.push({
      id: `kanji-${k.character}`,
      kind: 'kanji',
      label: k.character,
      sublabel: `${k.hanviet ? `${k.hanviet} · ` : ''}${viMeanings[0] ?? ''} · ${k.strokes} nét`,
      lesson: k.lesson,
      badge: `${k.strokes} nét`,
      href: `/hoc/tra-cuu/kanji/${encodeURIComponent(k.character)}`,
      keys: [
        k.character,
        ...(k.hanviet ? [normalizeSearchText(k.hanviet), k.hanviet.toLowerCase()] : []),
        ...viNorms,
        ...viMeanings.map((m) => m.toLowerCase()),
        ...k.onyomi.map((o) => o.toLowerCase()),
        ...k.kunyomi.map((ku) => ku.toLowerCase()),
        ...onyomiHira,
        ...kunyomiRomaji,
        ...onyomiRomaji,
      ],
    });
  }

  const allVerbs = getAllVerbs();
  for (const v of allVerbs) {
    const plainVerb = stripFurigana(v.verb);
    const meaningNorm = normalizeSearchText(v.meaning.vi);
    const dictRomaji = wanakana.toRomaji(v.dictionary);

    entries.push({
      id: `verb-${v.id}`,
      kind: 'verb',
      label: v.verb,
      sublabel: `${v.masu} · ${v.meaning.vi}`,
      lesson: v.lesson,
      badge: `Nhóm ${v.group}`,
      href: `/hoc/tra-cuu/dong-tu?q=${encodeURIComponent(v.masu)}`,
      keys: [
        plainVerb.toLowerCase(),
        v.masu.toLowerCase(),
        v.dictionary.toLowerCase(),
        v.te.toLowerCase(),
        v.ta.toLowerCase(),
        v.nai?.toLowerCase() ?? '',
        dictRomaji.toLowerCase(),
        meaningNorm,
        v.meaning.vi.toLowerCase(),
        ...senseKeys(v.meaning.vi),
        `nhom ${v.group}`,
      ],
    });
  }

  const allTables = getAllReferenceDocs();
  for (const t of allTables) {
    entries.push({
      id: `table-${t.slug}`,
      kind: 'table',
      label: t.title.vi,
      sublabel: t.description.vi,
      badge: 'Tham chiếu',
      href: `/hoc/tra-cuu/bang/${t.slug}`,
      keys: [
        normalizeSearchText(t.title.vi),
        t.title.vi.toLowerCase(),
        t.title.en?.toLowerCase() ?? '',
        normalizeSearchText(t.description.vi),
        t.description.vi.toLowerCase(),
        t.slug,
      ],
    });
  }

  for (const entry of entries) entry.keys = entry.keys.map((k) => k.normalize('NFC'));

  cachedSearchIndex = entries;
  return entries;
}

function matchRank(keys: string[], needles: string[], maxRank: number): number {
  let best = 0;
  for (const key of keys) {
    if (!key) continue;
    for (const needle of needles) {
      if (!needle) continue;
      for (let at = key.indexOf(needle); at !== -1; at = key.indexOf(needle, at + 1)) {
        const rank =
          at === 0 ? (key === needle ? 1 : 2) : /[\s\p{P}\p{S}]/u.test(key[at - 1]!) ? 3 : 4;
        if (rank <= maxRank && (best === 0 || rank < best)) best = rank;
        if (best === 1) return best;
      }
    }
  }
  return best;
}

export function executeSearch(
  entries: SearchEntry[],
  query: string
): { results: SearchEntry[]; totalMatches: number } {
  const trimmed = query.trim();
  if (!trimmed) {
    return { results: [], totalMatches: 0 };
  }

  const qRaw = trimmed.normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
  const qNorm = normalizeSearchText(trimmed);
  const accented = qRaw !== qNorm;
  const loose = [qRaw, qNorm, wanakana.toKana(qRaw)];
  const featureMaxRank = trimmed.length < 2 ? 2 : 3;

  const ranked: Array<{ entry: SearchEntry; rank: number }> = [];
  const collect = (features: boolean, needles: string[], maxRank: number) => {
    for (const entry of entries) {
      if ((entry.kind === 'feature') !== features) continue;
      const rank = matchRank(entry.keys, needles, maxRank);
      if (rank) ranked.push({ entry, rank });
    }
  };

  collect(true, loose, featureMaxRank);
  const featureCount = ranked.length;
  if (accented) collect(false, [qRaw], 3);
  if (ranked.length === featureCount) collect(false, loose, 4);

  ranked.sort((a, b) => a.rank - b.rank);

  const grouped = new Map<SearchKind, { rank: number; items: SearchEntry[] }>();
  for (const { entry, rank } of ranked) {
    const group = grouped.get(entry.kind);
    if (!group) grouped.set(entry.kind, { rank, items: [entry] });
    else if (group.items.length < MAX_PER_GROUP[entry.kind]) group.items.push(entry);
  }

  const results = [...grouped]
    .sort(([a, x], [b, y]) => x.rank - y.rank || KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b))
    .flatMap(([, group]) => group.items)
    .slice(0, 20);

  return { results, totalMatches: ranked.length };
}

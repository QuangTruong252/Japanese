import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseFurigana, stripFurigana } from './japanese.ts';
import { splitMorae } from './pitch.ts';
import { LAST_LESSON, LAST_N5_LESSON } from './lesson-range.ts';

interface VocabWordData {
  id: string;
  word: string;
  kana: string;
  verbForms?: { masuKana?: string };
  hanviet?: string;
  pitch?: number[];
  masuPitch?: number[];
  notes?: { vi?: string };
  example?: { note?: { vi?: string } };
}

interface LessonVocabFile {
  lesson: number;
  words: VocabWordData[];
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const KANJI_RE = /[\u4e00-\u9faf]/;
const JUNK_RE = /[\[\]()（）/\\,.;:?!0-9]/;

function loadAllLessons(): LessonVocabFile[] {
  const lessons: LessonVocabFile[] = [];
  for (let i = 1; i <= LAST_LESSON; i += 1) {
    const filePath = path.join(DATA_DIR, i > LAST_N5_LESSON ? 'n4' : 'n5', 'vocab', `lesson-${String(i).padStart(2, '0')}.json`);
    lessons.push(JSON.parse(fs.readFileSync(filePath, 'utf8')) as LessonVocabFile);
  }
  return lessons;
}

function assertValidPitchArray(
  arr: number[],
  kana: string,
  label: string,
): void {
  assert.ok(Array.isArray(arr) && arr.length > 0, `${label}: phải là mảng khác rỗng`);
  const maxMora = splitMorae(kana).length;
  const seen = new Set<number>();
  for (const n of arr) {
    assert.ok(
      Number.isInteger(n) && n >= 0 && n <= maxMora,
      `${label}: giá trị pitch ${n} phải nằm trong [0, ${maxMora}]`,
    );
    assert.ok(!seen.has(n), `${label}: giá trị pitch ${n} bị trùng`);
    seen.add(n);
  }
}

test('mọi từ có Kanji ở đầu mục đều có hanviet viết hoa hợp lệ và không gán hanviet từ ví dụ', () => {
  const lessons = loadAllLessons();
  for (const { lesson, words } of lessons) {
    for (const w of words) {
      const head = stripFurigana(w.word).replace(/\[[^\]]*\]/g, '').replace(/[〜～]/g, '');
      if (!KANJI_RE.test(head)) {
        assert.equal(
          w.hanviet,
          undefined,
          `Bài ${lesson} (${w.id}): đầu mục không có Kanji nhưng lại có hanviet "${w.hanviet}"`,
        );
        continue;
      }
      assert.ok(
        typeof w.hanviet === 'string' && w.hanviet.trim().length > 0,
        `Bài ${lesson} (${w.id}): thiếu hanviet cho "${head}"`,
      );
      assert.equal(
        w.hanviet,
        w.hanviet.toLocaleUpperCase('vi-VN'),
        `Bài ${lesson} (${w.id}): hanviet "${w.hanviet}" phải viết hoa`,
      );
      assert.ok(
        !JUNK_RE.test(w.hanviet),
        `Bài ${lesson} (${w.id}): hanviet "${w.hanviet}" chứa ngoặc hoặc ký tự thừa`,
      );
    }
  }
});

test('pitch và masuPitch hợp lệ theo mora của kana và độ phủ pitch N5 >= 70%', () => {
  const lessons = loadAllLessons();
  let totalWords = 0;
  let pitchCount = 0;

  for (const { lesson, words } of lessons) {
    // Bài N4 tự soạn, chưa có nguồn trọng âm nên không tính vào độ phủ.
    const counted = lesson <= LAST_N5_LESSON ? 1 : 0;
    for (const w of words) {
      totalWords += counted;
      if (w.pitch !== undefined) {
        pitchCount += counted;
        assertValidPitchArray(w.pitch, w.kana, `Bài ${lesson} (${w.id}) pitch`);
      }
      if (w.masuPitch !== undefined) {
        assert.ok(
          w.verbForms?.masuKana,
          `Bài ${lesson} (${w.id}): có masuPitch nhưng thiếu verbForms.masuKana`,
        );
        assertValidPitchArray(
          w.masuPitch,
          w.verbForms.masuKana,
          `Bài ${lesson} (${w.id}) masuPitch`,
        );
      }
    }
  }

  const coverage = pitchCount / totalWords;
  assert.ok(
    coverage >= 0.7,
    `Độ phủ pitch phải >= 70%, hiện tại ${(coverage * 100).toFixed(1)}% (${pitchCount}/${totalWords})`,
  );
});

test('kiểm tra hồi quy QA cho Hán Việt, đồng âm, POS, masuPitch và cú pháp notes.vi', () => {
  const lessons = loadAllLessons();
  const byKey = new Map<string, VocabWordData>();
  for (const { lesson, words } of lessons) {
    for (const w of words) {
      byKey.set(`${lesson}:${w.id}`, w);
      for (const [field, text] of [
        ['notes.vi', w.notes?.vi],
        ['example.note.vi', w.example?.note?.vi],
      ] as const) {
        if (!text) continue;
        const segs = parseFurigana(text);
        for (const seg of segs) {
          assert.ok(
            !seg.base.includes('[') && !seg.base.includes(']'),
            `Bài ${lesson} (${w.id}): ${field} có ngoặc furigana vỡ ở "${seg.base}"`,
          );
        }
      }
    }
  }

  assert.equal(byKey.get('2:tokei')?.hanviet, 'THỜI KẾ');

  for (const key of ['11:imasu-kodomo', '11:imasu-nihon', '21:arimasu-evento', '21:yamemasu', '22:kakemasu-gafas']) {
    assert.equal(byKey.get(key)?.hanviet, undefined, `${key} không được có hanviet`);
  }

  for (const key of ['3:ja', '11:kagetsu', '14:are-sorpresa']) {
    assert.equal(byKey.get(key)?.pitch, undefined, `${key} không được gán pitch đồng âm sai`);
  }

  assert.deepEqual(byKey.get('22:tsugou')?.pitch, [0]);
  assert.deepEqual(byKey.get('3:ikura')?.pitch, [1]);

  assert.deepEqual(byKey.get('14:kopii-shimasu')?.masuPitch, [1]);
  assert.deepEqual(byKey.get('20:shuuri-shimasu')?.masuPitch, [1]);
  assert.deepEqual(byKey.get('24:annai-shimasu')?.masuPitch, [3]);
});

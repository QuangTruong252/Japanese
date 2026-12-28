import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripFurigana, toKanaSentence } from './japanese.ts';
import { AVAILABLE_LESSONS, loadLesson, loadVocab } from './lessons.ts';
import {
  ALLOWED, FORM_LESSON, IGNORED_IN_READING, KANJI, assertDialogueSpacing, buildScope, outOfScope, verbForms, wordParts, wordsUpTo,
} from './scope-check.test-helpers.ts';

const UNUSED_EXPRESSIONS: Record<number, Record<string, string>> = {
  26: {
    'kibun-ga-warui': 'Có trong hội thoại ở dạng quá khứ 気分が悪かった nên test không khớp được với cách viết từ điển.',
    sonna: 'Cùng nhóm với こんな đã có trong hội thoại; thêm そんな hay あんな nữa sẽ gượng.',
    anna: 'Cùng nhóm với こんな đã có trong hội thoại; thêm そんな hay あんな nữa sẽ gượng.',
    gaisha: 'Hậu tố ghép tên ngành (ガス会社); ba tình huống bài 26 không nói đến công ty nào.',
    sama: '〜様 chỉ dùng với khách hoặc trong thư; ba tình huống bài 26 đều giữa người quen.',
  },
  28: {
    'ka-suffix': 'Hậu tố ghép tên ngành (小説家, 音楽家); ba tình huống bài 28 không nói về nghề của ai.',
    'ki-suffix': 'Hậu tố ghép tên máy (洗濯機, 掃除機); ba tình huống bài 28 không nhắc tới đồ điện.',
  },
  1: { chan: 'Ba tình huống bài 1 đều giữa người lớn; 〜ちゃん dùng cho trẻ em sẽ gượng.' },
  17: {
    'ni-san-nichi': 'Từ vựng chỉ ghi bằng chữ số (2、3日) mà hội thoại cấm chữ số; câu thoại dùng 二三日 nhưng test không khớp được chữ Hán với bản chữ số.',
    'ni-san': 'Cùng lý do ni-san-nichi: 2、3〜 chỉ có chữ số; câu thoại bài 17 không cần thêm một cụm 二三〜 nào khác.',
  },
  20: {
    'onaka-ippai': 'Cụm chỉ có dạng lịch sự (おなかがいっぱいです); Mai nói thể thường với Tanaka nên không có chỗ tự nhiên cho nó.',
  },
};

test('dấu cách hội thoại: ngắt sau dấu kết câu và giới hạn cụm không tính furigana', () => {
  const at = 'l01-hajimemashite câu 0';
  assert.doesNotThrow(() => assertDialogueSpacing('はじめまして。 マイです。', 'はじめまして。 マイです。', at));
  for (const punctuation of ['。', '？', '！']) {
    const joined = `はじめまして${punctuation}マイです。`;
    assert.throws(() => assertDialogueSpacing(joined, 'はじめまして。 マイです。', at), /l01-hajimemashite câu 0: jp cụm .*thiếu dấu cách/u);
    assert.throws(() => assertDialogueSpacing('はじめまして。 マイです。', joined, at), /l01-hajimemashite câu 0: kana cụm .*thiếu dấu cách/u);
  }
  assert.doesNotThrow(() => assertDialogueSpacing('難[むずか]しいですが、 おもしろいです。', 'むずかしいですが、 おもしろいです。', at));
  assert.throws(() => assertDialogueSpacing('マイさん、いらっしゃい。', 'マイさん、いらっしゃい。', at), /l01-hajimemashite câu 0: jp cụm "マイさん、いらっしゃい。".*tối đa 10/u);
});

test('phạm vi từ: từ ghép bị tách và từ đã chia vẫn khớp từ vựng, từ bài sau bị bắt', async () => {
  const lesson1 = buildScope(await wordsUpTo(1), ['田中']);
  assert.deepEqual(outOfScope('田中さんは会社員ですか。', lesson1), []);
  assert.deepEqual(outOfScope('中国人じゃありません。', lesson1), []);
  assert.deepEqual(outOfScope('どうぞよろしくお願いします。', lesson1), []);
  assert.deepEqual(outOfScope('これは本です。', lesson1), ['これ', '本']);
  assert.deepEqual(outOfScope('初めまして。', lesson1), ['初め', 'まして']);
  assert.deepEqual(outOfScope('毎晩勉強します。', buildScope(await wordsUpTo(4))), []);
  assert.deepEqual(outOfScope('きのう学校へ行きませんでした。', buildScope(await wordsUpTo(5))), []);
  const lesson2 = buildScope(await wordsUpTo(2), ['マイ']);
  assert.deepEqual(outOfScope('マイさんのじゃありません。', lesson2), []);
  assert.deepEqual(outOfScope('私のではありません。', lesson2), []);
  assert.deepEqual(outOfScope('学生ではありません。', lesson1), []);
  assert.deepEqual(outOfScope('本があります。', buildScope(await wordsUpTo(5))), ['あり']);
});

test('từ học ở bài sau nhưng trùng dạng với từ đã học vẫn bị phát hiện', async () => {
  const at = async (text: string, lesson: number) => outOfScope(text, buildScope(await wordsUpTo(lesson), [], lesson));
  assert.deepEqual(await at('雑誌はいりません。', 14), ['はいり']);
  assert.deepEqual(await at('お金がいります。', 14), ['いり']);
  assert.deepEqual(await at('お金がいります。', 20), []);
  assert.deepEqual(await at('ここへ持って来ましょうか。', 14), ['来']);
  assert.deepEqual(await at('ここへ持って来ましょうか。', 17), []);
});

test('thể động từ đọc từ token, cụm học thuộc không tính', async () => {
  const forms = (text: string, phrases: string[] = []) => verbForms(text, phrases).map((f) => f.form);
  assert.deepEqual(forms('毎朝六時に起きます。'), ['masu']);
  assert.deepEqual(forms('きのう映画を見ませんでした。'), ['masu']);
  assert.deepEqual(forms('ちょっと待ってください。'), ['te']);
  assert.deepEqual(forms('たばこを吸わないでください。'), ['nai']);
  assert.deepEqual(forms('泳ぐことができます。'), ['dictionary', 'masu']);
  assert.deepEqual(forms('富士山に登ったことがあります。'), ['ta', 'masu']);
  assert.deepEqual(forms('本を読んだ。'), ['ta']);
  assert.deepEqual(forms('元気だ。'), ['plain']);
  assert.deepEqual(forms('元気だった。'), ['plain']);
  assert.deepEqual(forms('きれいな花です。'), []);
  assert.deepEqual(forms('静かな町です。'), []);
  assert.deepEqual(forms('学生ではありません。'), []);
  assert.deepEqual(forms('学生ではありませんでした。'), []);
  assert.deepEqual(forms('私のじゃありません。'), []);
  assert.deepEqual(forms('私のじゃありませんでした。'), []);
  assert.deepEqual(forms('私のではありません。'), []);
  assert.deepEqual(forms('マイさんのじゃありません。'), []);
  assert.deepEqual(forms('本があります。'), ['masu']);
  assert.deepEqual(forms('時間がない。'), ['plain']);
  assert.deepEqual(forms('行きたいです。'), ['tai']);
  assert.deepEqual(forms('いっしょに行きませんか。'), ['invite']);
  assert.deepEqual(forms('行きましょう。'), ['invite']);
  assert.deepEqual(forms('行きません。'), ['masu']);
  assert.deepEqual(forms('行きませんでした。'), ['masu']);
  assert.deepEqual(forms('いらっしゃいませ。'), ['masu']);
  assert.deepEqual(forms('いらっしゃいませ。', ['いらっしゃいませ']), []);
  assert.deepEqual(forms('これを見せてください。', ['見せてください']), []);
  const lesson3 = buildScope(await wordsUpTo(3));
  assert.deepEqual(forms('いらっしゃいませ。', lesson3.phrases), []);
  assert.deepEqual(forms('これを見せてください。', lesson3.phrases), []);
  assert.deepEqual(forms('毎日勉強する。', buildScope(await wordsUpTo(4)).phrases), ['dictionary']);
  assert.deepEqual(forms('勉強した。', buildScope(await wordsUpTo(10)).phrases), ['ta']);
});

test('thể học sau bài 26 bị nhận ra khi dùng sớm', () => {
  const later = (text: string) => verbForms(text, []).map((f) => f.form).filter((form) => FORM_LESSON[form] > 26);
  assert.deepEqual(later('たくさん食べられます。'), ['potential']);
  assert.deepEqual(later('来られますか。'), ['potential']);
  assert.deepEqual(later('いっしょに行こう。'), ['volitional']);
  assert.deepEqual(later('急げ。'), ['imperative']);
  assert.deepEqual(later('早く起きれば間に合います。'), ['conditional']);
  assert.deepEqual(later('安ければ買います。'), ['conditional']);
  assert.deepEqual(later('電車で足を踏まれた。'), ['passive']);
  assert.deepEqual(later('野菜を食べさせました。'), ['causative']);
  assert.deepEqual(later('見てください。'), []);
  assert.deepEqual(later('これをください。'), []);
  assert.deepEqual(later('薬を飲まなければなりません。'), []);
  assert.deepEqual(later('雨が降ったら、行きません。'), []);
});

test('phạm vi từ: 行ったら là 行く, động từ する có ghi chú kết hợp vẫn khớp', async () => {
  const scope = buildScope(await wordsUpTo(26));
  assert.deepEqual(outOfScope('タクシーで行ったら、間に合いますよ。', scope), []);
  assert.deepEqual(outOfScope('先生に連絡してください。', scope), []);
});

const ID = /^l(\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*$/u;

test('hội thoại: cấu trúc, cách đọc, phạm vi từ và thể động từ theo bài', async () => {
  const ids = new Set<string>();
  for (const lesson of AVAILABLE_LESSONS) {
    const dialogues = (await loadLesson(lesson)).dialogues ?? [];
    if (dialogues.length === 0) continue;
    assert.ok(dialogues.length >= 2 && dialogues.length <= 3, `bài ${lesson}: cần 2–3 tình huống`);
    const words = await wordsUpTo(lesson);
    const byId = new Map(words.map((w) => [w.id, w]));
    const allowed = ALLOWED.filter((a) => a.from <= lesson).map((a) => a.token);
    const used = new Set<string>();

    for (const d of dialogues) {
      const where = `bài ${lesson} ${d.id}`;
      assert.match(d.id, ID, where);
      assert.equal(Number(ID.exec(d.id)![1]), lesson, `${where}: số bài trong id`);
      assert.ok(!ids.has(d.id), `${where}: id trùng`);
      ids.add(d.id);
      assert.ok(d.title.vi.trim(), `${where}: thiếu tiêu đề`);
      assert.ok(d.roles.length >= 2, `${where}: cần ít nhất 2 vai`);
      const roleIds = new Set(d.roles.map((r) => r.id));
      assert.equal(roleIds.size, d.roles.length, `${where}: id vai trùng`);
      assert.ok(d.lines.length >= 4 && d.lines.length <= 10, `${where}: cần 4–10 câu`);
      for (const role of d.roles) {
        assert.doesNotMatch(stripFurigana(role.name), /[[\]]/u, `${where}: tên vai ${role.id} sai cú pháp furigana`);
        assert.doesNotMatch(toKanaSentence(role.name), KANJI, `${where}: tên vai ${role.id} có chữ Hán thiếu cách đọc`);
        assert.ok(d.lines.some((l) => l.speaker === role.id), `${where}: vai ${role.id} không nói câu nào`);
      }
      const names = d.roles.map((r) => stripFurigana(r.name).replace(/[ 　]/gu, ''));
      const scope = buildScope(words, [...names, ...allowed], lesson);

      d.lines.forEach((line, i) => {
        const at = `${where} câu ${i}`;
        assert.ok(roleIds.has(line.speaker), `${at}: người nói không thuộc vai`);
        assert.ok(line.kana && line.translation.vi.trim(), `${at}: thiếu kana hoặc nghĩa`);
        const written = stripFurigana(line.jp);
        assertDialogueSpacing(line.jp, line.kana ?? '', at);
        assert.doesNotMatch(written, /[[\]]/u, `${at}: ngoặc vuông không phải furigana`);
        assert.doesNotMatch(line.jp + (line.kana ?? ''), /[0-9０-９]/u, `${at}: dùng chữ số (TTS đọc thừa)`);
        const reading = toKanaSentence(line.jp).replace(IGNORED_IN_READING, '');
        assert.doesNotMatch(reading, KANJI, `${at}: chữ Hán thiếu cách đọc`);
        assert.equal(reading, (line.kana ?? '').replace(IGNORED_IN_READING, ''), `${at}: kana lệch furigana`);

        const text = written.replace(/[ 　]/gu, '');
        assert.deepEqual(outOfScope(text, scope), [], `${at}: từ ngoài phạm vi bài 1–${lesson}`);
        for (const { form, surface } of verbForms(text, scope.phrases)) {
          assert.ok(FORM_LESSON[form] <= lesson, `${at}: ${surface} dùng thể ${form}, học từ bài ${FORM_LESSON[form]}`);
        }
        for (const id of line.vocabIds ?? []) {
          const word = byId.get(id);
          assert.ok(word, `${at}: vocabIds ${id} không thuộc bài 1–${lesson}`);
          assert.ok(wordParts(word).some((p) => text.includes(p)), `${at}: câu không chứa ${id}`);
          used.add(id);
        }
      });
    }

    const lessonWords = await loadVocab(lesson);
    const skipped = UNUSED_EXPRESSIONS[lesson] ?? {};
    for (const id of Object.keys(skipped)) {
      const isExpression = lessonWords.some((w) => w.id === id && w.type === 'expression');
      assert.ok(isExpression, `bài ${lesson}: UNUSED_EXPRESSIONS ${id} không phải câu giao tiếp của bài`);
      assert.ok(!used.has(id), `bài ${lesson}: UNUSED_EXPRESSIONS ${id} đã có trong vocabIds, cần bỏ khỏi danh sách`);
    }
    for (const w of lessonWords) {
      if (w.type !== 'expression' || w.id in skipped) continue;
      assert.ok(used.has(w.id), `bài ${lesson}: câu giao tiếp ${w.id} chưa có trong vocabIds của câu nào`);
    }
  }
});

test('grammarIds: thuộc điểm ngữ pháp cùng bài, không trùng, và có ít nhất một dòng được gắn', async () => {
  let tagged = 0;
  for (const lesson of AVAILABLE_LESSONS) {
    const { grammar, dialogues = [] } = await loadLesson(lesson);
    const grammarIds = new Set(grammar.map((g) => g.id));
    for (const d of dialogues) {
      d.lines.forEach((line, i) => {
        const ids = line.grammarIds ?? [];
        const at = `bài ${lesson} ${d.id} câu ${i}`;
        assert.equal(new Set(ids).size, ids.length, `${at}: grammarIds trùng lặp`);
        for (const id of ids) assert.ok(grammarIds.has(id), `${at}: grammarIds "${id}" không thuộc ngữ pháp bài ${lesson}`);
        if (ids.length) tagged++;
      });
    }
  }
  assert.ok(tagged > 0, 'chưa dòng hội thoại nào có grammarIds');
});

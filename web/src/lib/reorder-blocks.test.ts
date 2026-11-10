import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitReorderBlocks } from './reorder-blocks.ts';
import { AVAILABLE_N5_LESSONS, loadLessons } from './lessons.ts';
import { stripFurigana } from './japanese.ts';
import { tokenizer } from './scope-check.test-helpers.ts';

test('お dính cuối khối trước thì chuyển sang danh từ sau; khối không vắt qua 。 và …', () => {
  assert.deepEqual(
    splitReorderBlocks('どうしてお 酒[さけ]を 飲[の]みませんか。…あした 仕事[しごと]がありますから。'),
    ['どうして', 'お酒[さけ]を', '飲[の]みませんか。', '…あした', '仕事[しごと]がありますから。'],
  );
});

test('ご đứng riêng và … đứng riêng đều đi với khối ngay sau (chuỗi thử cấu trúc, không dùng làm câu học)', () => {
  // Câu thật của bài 13 chỉ ra 3 khối nên bị bỏ; thêm một khối ở cuối chỉ để kiểm cách dính khối.
  assert.equal(splitReorderBlocks('ご 注文[ちゅうもん]は？… 牛[ぎゅう]どんを お 願[ねが]いします。'), null);
  const blocks = splitReorderBlocks('ご 注文[ちゅうもん]は？… 牛[ぎゅう]どんを お 願[ねが]いします。 ね');
  assert.ok(blocks);
  assert.ok(blocks.includes('ご注文[ちゅうもん]は？'));
  assert.ok(blocks.includes('…牛[ぎゅう]どんを'));
  assert.ok(blocks.includes('お願[ねが]いします。'));
  assert.equal(blocks.some((b) => b === '…' || b === 'お' || b === 'ご'), false);
});

test('thừa khối thì chỉ gộp khối liền nhau trong cùng một câu', () => {
  const blocks = splitReorderBlocks('あの 人[ひと]は 毎日[まいにち] 会社[かいしゃ]へ 行[い]きます。…そうですか。 私[わたし]も 行[い]きます。')!;
  assert.ok(blocks.length >= 4 && blocks.length <= 6);
  for (const block of blocks) {
    assert.doesNotMatch(block, /[。？！].+/u, `${block} vắt qua dấu kết câu`);
    assert.doesNotMatch(block, /.+…/u, `${block} vắt qua …`);
  }
});

test('số Ả Rập dính với ký tự đếm sau nó', () => {
  const blocks = splitReorderBlocks('いつ 日本[にほん]へ 来[き]ましたか。…3 月[がつ]25 日[にち]に 来[き]ました。')!;
  assert.ok(blocks.includes('…3月[がつ]25日[にち]に'));
});

test('câu không chia được 4–6 khối có nghĩa thì bỏ; bảng chia động từ cũng bỏ', () => {
  assert.equal(splitReorderBlocks('お 酒[さけ]は 全然[ぜんぜん] 飲[の]みません。'), null);
  assert.equal(splitReorderBlocks('食[た]べます → 食[た]べて → 食[た]べた'), null);
  assert.equal(splitReorderBlocks('わたしは 学生[がくせい]です。'), null);
});

test('この/その/あの/どの đi liền danh từ ngay sau, trừ khi đứng trước mệnh đề', () => {
  assert.deepEqual(
    splitReorderBlocks('ミラーさんはどの 人[ひと]ですか。…あの 背[せ]が 高[たか]い 人[ひと]です。'),
    ['ミラーさんは', 'どの人[ひと]ですか。', '…あの', '背[せ]が', '高[たか]い', '人[ひと]です。'],
  );
  assert.deepEqual(
    splitReorderBlocks('この 傘[かさ]はあなたのですか。…いいえ、 違[ちが]います。…そうですか。'),
    ['この傘[かさ]はあなたのですか。', '…いいえ、', '違[ちが]います。', '…そうですか。'],
  );
});

test('dữ liệu thật: mọi ranh giới khối của mọi câu sắp xếp sinh từ bài 1–25 trùng ranh giới token (không cắt giữa từ)', async () => {
  const lessons = await loadLessons([...AVAILABLE_N5_LESSONS]);
  const bad: string[] = [];
  let checked = 0;
  for (const lesson of lessons) {
    for (const point of lesson.grammar) {
      for (const example of point.examples) {
        const blocks = splitReorderBlocks(example.jp);
        if (!blocks) continue;
        checked++;
        const plain = blocks.map((block) => stripFurigana(block));
        const edges = new Set<number>();
        let end = 0;
        for (const token of tokenizer.tokenize(plain.join(''))) {
          end += token.surface_form.length;
          edges.add(end);
        }
        let at = 0;
        for (let i = 0; i < plain.length - 1; i++) {
          at += plain[i]!.length;
          if (!edges.has(at)) bad.push(`bài ${lesson.number} ${point.id}: ${plain[i]} | ${plain[i + 1]}`);
        }
      }
    }
  }
  assert.ok(checked >= 30, `chỉ ${checked} câu sắp xếp`);
  assert.deepEqual(bad, []);
});

test('các từ ghép từng bị cắt dính liền trong ví dụ nguồn (食べ物, 読み方, 買い物, 引っ越し, スペイン語)', async () => {
  const lessons = await loadLessons([7, 8, 14, 16, 24]);
  const jps = lessons.flatMap((l) => l.grammar.flatMap((g) => g.examples.map((e) => e.jp)));
  for (const word of ['食[た]べ物[もの]', '読[よ]み方[かた]', '買[か]い物[もの]', '引[ひ]っ越[こ]し', 'スペイン語[ご]']) {
    assert.ok(jps.some((jp) => jp.includes(word)), `${word} không còn dính liền trong ví dụ`);
  }
  for (const split of ['食[た]べ 物[もの]', '読[よ]み 方[かた]', '買[か]い 物[もの]', '引[ひ]っ 越[こ]し', 'スペイン 語[ご]']) {
    assert.ok(!jps.some((jp) => jp.includes(split)), `${split} còn dấu cách giữa từ`);
  }
});

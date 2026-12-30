import { test } from 'node:test';
import { ALL } from './catalogs-all.ts';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import readings from '../data/n5/listening-readings.json' with { type: 'json' };
import { generateQuestions } from './questions.ts';
import { resolveListening } from './listening-readings.ts';
import { AVAILABLE_LESSONS, loadLessons, loadVocabMap } from './lessons.ts';
import { containsKanji, normalizeJapaneseInput, parseFurigana, stripFurigana, toKanaSentence, unwrapOptionalBrackets } from './japanese.ts';
import { checkTextAnswer } from './practice.ts';
import { cleanDisplayWord } from './conjugation.ts';
import { CLUSTERS } from './week0.ts';
import type { QuestionItem } from '../types/index.ts';

const lessons = await loadLessons([...AVAILABLE_LESSONS]);
const vocabByLesson = await loadVocabMap([...AVAILABLE_LESSONS]);
const questions = generateQuestions(lessons, vocabByLesson, ALL.drills.items);
const listening = questions.filter((q) => q.type === 'listening');
const byId = new Map(listening.map((q) => [q.id, q]));
const NOT_SPOKEN = /[\[\]→／（）0-9０-９A-Za-zＡ-Ｚａ-ｚ]/;
type Entry = { kana?: string; accept?: string[]; drop?: string; source?: string };
const decisions = readings as Record<string, Entry>;

test('đủ 62 quyết định: mỗi ID hoặc có bản đọc kèm nguồn, hoặc bị loại kèm lý do', () => {
  const entries = Object.entries(decisions);
  assert.equal(entries.length, 62);
  for (const [id, e] of entries) {
    if (e.drop) {
      assert.ok(!byId.has(id), `${id} bị loại nhưng vẫn sinh câu`);
    } else {
      assert.ok(e.kana && e.source, `${id} thiếu kana hoặc nguồn`);
      assert.ok(!containsKanji(e.kana!) && !NOT_SPOKEN.test(e.kana!), `${id}: bản đọc còn ký hiệu`);
      assert.equal(byId.get(id)?.answer, e.kana, `${id} không sinh theo bản duyệt`);
    }
  }
});

test('không câu nghe nào ở 50 bài chứa ký hiệu biên soạn, chữ số hay chữ Latin', () => {
  assert.ok(listening.length > 600);
  for (const q of listening) {
    assert.ok(!NOT_SPOKEN.test(toKanaSentence(q.prompt)), `${q.id}: ${q.prompt}`);
    assert.ok(!NOT_SPOKEN.test(String(q.answer)), `${q.id} đáp án: ${q.answer}`);
  }
});

const grade = (id: string, input: string) => checkTextAnswer(input, byId.get(id)!);

test('số + đơn vị: nhận cách đọc kana và cách viết số tương ứng, bác số khác', () => {
  assert.ok(grade('listening-11-numerales-1', 'がいこくじんのがくせいがふたりいます'));
  assert.ok(!grade('listening-11-numerales-1', 'がいこくじんのがくせいがににんいます'));
  assert.ok(!grade('listening-11-numerales-1', 'がいこくじんのがくせいが2ふたりいます'));
  assert.ok(grade('listening-04-ima-nanji-1', 'いまくじはんです。'));
  assert.ok(grade('listening-04-ima-nanji-1', 'いま 9じ はんです'));
  assert.ok(grade('listening-04-ima-nanji-1', 'ima kuji han desu'));
  assert.ok(!grade('listening-04-ima-nanji-1', 'いまはちじはんです'));
  assert.ok(!grade('listening-04-ima-nanji-1', 'いま8じはんです'));
  assert.ok(!grade('listening-04-ima-nanji-1', 'いま9 くじ はんです'));
});

test('ngoặc tùy chọn: câu đã chọn phải gõ đủ, thiếu trợ từ hoặc rỗng bị bác', () => {
  const id = 'listening-07-omision-particulas-0';
  assert.equal(byId.get(id)!.answer, 'コーヒーは、いかがですか。');
  assert.ok(grade(id, 'コーヒーは、いかがですか'));
  assert.ok(!grade(id, 'コーヒー、いかがですか。'));
  assert.ok(!grade(id, 'コーヒー[は]、いかがですか。'));
  assert.ok(!grade(id, ''));
  assert.ok(!grade(id, '   '));
});

test('câu có tên viết tắt Latin: có cách đọc trong dữ liệu thì dùng, không thì loại', () => {
  assert.equal(byId.get('listening-07-agemasu-1')!.answer, 'ともだちに シーディーを かしました。');
  for (const id of ['listening-01-no-0', 'listening-07-wa-nan-desu-ka-0', 'listening-07-wa-nan-desu-ka-2']) assert.ok(!byId.has(id), id);
});

test('bảng chuyển dạng và nhãn nhóm không thành câu nghe', () => {
  assert.equal(listening.filter((q) => /^listening-(14-grupos|17-forma|18-forma|19-forma|20-uso-estilos-0)/.test(q.id)).length, 0);
});

test('ví dụ mới có ký hiệu không lọt lại: ví dụ chưa duyệt còn ngoặc, mũi tên hay chữ số bị loại', () => {
  const make = (prompt: string): QuestionItem => ({
    id: 'listening-99-moi-0', type: 'listening', lesson: 1, auxiliaryLessons: [1], targetId: 'grammar-01-01', prompt, context: '', answer: toKanaSentence(prompt),
  });
  assert.equal(resolveListening(make('どこ[へ]も いきます。')), null);
  assert.equal(resolveListening(make('あ → い')), null);
  assert.equal(resolveListening(make('3 じです。')), null);
  assert.equal(resolveListening(make('ABCです。')), null);
  assert.equal(resolveListening(make('学校[がっこう]へ いきます。'))?.answer, 'がっこうへ いきます。');
});

test('phiên nháp cũ: câu nghe lỗi được chấm theo bản duyệt hoặc cho bỏ qua, không ném lỗi', () => {
  const old = (id: string, prompt: string): QuestionItem => ({
    id, type: 'listening', lesson: 4, auxiliaryLessons: [4], targetId: 'grammar-04-01', prompt, context: '', answer: toKanaSentence(prompt),
  });
  const fixed = resolveListening(old('listening-04-ima-nanji-1', '今[いま]9 時[じ] 半[はん]です。'))!;
  assert.ok(checkTextAnswer('いまくじはんです', fixed));
  assert.equal(resolveListening(old('listening-17-forma-nai-0', '行[い]きます → 行[い]かない')), null);
});

test('Tuần 0: cả 5 cụm vẫn còn câu nghe', () => {
  for (const [a, b] of CLUSTERS) {
    assert.ok(listening.some((q) => q.lesson >= a && q.lesson <= b), `cụm ${a}–${b} hết câu nghe`);
  }
});

test('mc-read: đề bỏ ngoặc ngữ cảnh không bằng đáp án, và đúng 14 thẻ bị bỏ', () => {
  const read = questions.filter((q) => q.id.startsWith('mc-read-'));
  for (const q of read) {
    const bare = String(q.prompt).replace(/\[[^\]]*\]/g, '');
    assert.notEqual(bare, q.answer, q.id);
    assert.ok(containsKanji(bare), q.id);
  }
  const dropped = ['11-01', '11-02', '21-05', '21-08', '22-04', '27-05', '29-03', '32-05', '32-12', '33-12', '34-08', '34-50', '47-04', '50-24'];
  for (const k of dropped) assert.ok(!read.some((q) => q.id === `mc-read-vocab-${k}`), k);
  assert.equal(cleanDisplayWord('いる[子どもが〜]'), 'いる');
  assert.equal(cleanDisplayWord('お[酒]'), 'お[酒]');
});

const withoutPunctuation = (text: string) => text.replace(/[。、．，！？!?「」『』・…‥.\s]/g, '');
const kanjiForm = (q: QuestionItem) => stripFurigana(unwrapOptionalBrackets(q.explanationJp!));

test('mọi câu nghe được nhận khi bỏ hết dấu câu, ở cả dạng kana lẫn dạng chữ Hán', () => {
  for (const q of listening) {
    assert.ok(checkTextAnswer(withoutPunctuation(String(q.answer)), q), `${q.id} kana`);
    assert.ok(checkTextAnswer(withoutPunctuation(kanjiForm(q)), q), `${q.id} chữ Hán`);
    assert.ok(checkTextAnswer(kanjiForm(q), q), `${q.id} chữ Hán đủ dấu`);
  }
});

test('dấu ba chấm: gõ hay không, gõ kiểu nào cũng được', () => {
  const q = byId.get('listening-04-ima-nanji-0')!;
  for (const input of ['いま なんじですか。…しちじじゅっぷんです。', 'いま なんじですか。しちじじゅっぷんです。', 'いまなんじですか...しちじじゅっぷんです', 'いまなんじですか‥しちじじゅっぷんです', 'いまなんじですか。。。しちじじゅっぷんです', '今何時ですか。…7時10分です。']) {
    assert.ok(checkTextAnswer(input, q), input);
  }
  assert.equal(normalizeJapaneseInput('あ…い'), normalizeJapaneseInput('あい'));
  assert.equal(normalizeJapaneseInput('3.5'), normalizeJapaneseInput('3.5'));
  assert.notEqual(normalizeJapaneseInput('3.5'), normalizeJapaneseInput('35'));
});

test('số: nhận số Ả Rập, số chữ Hán và kana của đúng giá trị, bác số khác', () => {
  const accepted: [string, string[]][] = [
    ['listening-04-ima-nanji-1', ['今9時半です', '今九時半です', 'いまくじはんです', 'いま9じはんです']],
    ['listening-23-o-movimiento-0', ['2つ目の角を右へ曲がってください', '二つ目の角を右へ曲がってください', 'ふたつめのかどをみぎへまがってください']],
    ['listening-11-numerales-1', ['外国人の学生が2人います', '外国人の学生が二人います', 'がいこくじんのがくせいがふたりいます']],
    ['listening-11-gurai-dake-2', ['クラスに留学生が20人ぐらいいます', 'クラスに留学生が二十人ぐらいいます']],
    ['listening-16-dore-dono-2', ['どのバスに乗りますか。…16番のバスです', 'どのバスに乗りますか。…十六番のバスです']],
    ['listening-03-wa-lugar-desu-2', ['受付は1階です', '受付は一階です']],
    ['listening-25-moshi-0', ['もし1億円あったら、いろいろな国を旅行したいです', 'もし一億円あったらいろいろな国を旅行したいです']],
    ['listening-05-itsu-0', ['いつ日本へ来ましたか。…3月25日に来ました', 'いつ日本へ来ましたか。…三月二十五日に来ました']],
    ['listening-11-duracion-kai-1', ['1か月に2回母に電話をかけます', '1ヶ月に2回母に電話をかけます', '一か月に二回母に電話をかけます', '一ヶ月に二回母に電話をかけます']],
    ['listening-07-agemasu-1', ['友達にCDを貸しました', '友達にシーディーを貸しました', 'ともだちにCDをかしました', 'ともだちにシーディーをかしました']],
  ];
  for (const [id, inputs] of accepted) for (const input of inputs) assert.ok(grade(id, input), `${id}: ${input}`);
  const rejected: [string, string[]][] = [
    ['listening-04-ima-nanji-1', ['今8時半です', '今八時半です', 'いまはちじはんです', 'いま9くじはんです']],
    ['listening-23-o-movimiento-0', ['3つ目の角を右へ曲がってください', '三つ目の角を右へ曲がってください']],
    ['listening-11-numerales-1', ['外国人の学生が2ふたりいます', '外国人の学生が三人います', '外国人の学生が3人います']],
    ['listening-11-gurai-dake-2', ['クラスに留学生が二十一人ぐらいいます', 'クラスに留学生が30人ぐらいいます']],
    ['listening-05-itsu-0', ['いつ日本へ来ましたか。…三月二十六日に来ました']],
    ['listening-11-duracion-kai-1', ['二か月に二回母に電話をかけます']],
  ];
  for (const [id, inputs] of rejected) for (const input of inputs) assert.ok(!grade(id, input), `${id}: ${input}`);
});

test('ngoặc tùy chọn: phản hồi không còn ngoặc, furigana giữ nguyên, thiếu trợ từ bị bác ở cả hai dạng', () => {
  const ids = ['listening-05-doko-mo-0', 'listening-07-omision-particulas-0', 'listening-07-omision-particulas-1', 'listening-07-omision-particulas-2', 'listening-10-ya-nado-0', 'listening-13-tai-desu-1', 'listening-20-conversacion-informal-0', 'listening-20-conversacion-informal-2'];
  for (const id of ids) {
    const q = byId.get(id)!;
    assert.equal(q.explanationJp, unwrapOptionalBrackets(q.explanationJp!), id);
    assert.ok(!parseFurigana(q.explanationJp!).some((segment) => segment.base.includes('(')), id);
  }
  const tea = byId.get('listening-07-omision-particulas-2')!;
  assert.ok(parseFurigana(tea.explanationJp!).some((segment) => segment.base === '茶' && segment.ruby === 'ちゃ'));
  assert.ok(grade('listening-07-omision-particulas-2', 'お茶を、飲みませんか'));
  assert.ok(!grade('listening-07-omision-particulas-2', 'お茶、飲みませんか'));
  assert.ok(!grade('listening-07-omision-particulas-2', 'おちゃ、のみませんか'));
});

test('resolveListening áp hai lần cho cùng kết quả với mọi câu nghe và nháp cũ', () => {
  for (const q of listening) assert.deepEqual(resolveListening(resolveListening(q)!), resolveListening(q), q.id);
  for (const id of Object.keys(decisions).filter((key) => !decisions[key]!.drop)) {
    const stored = { ...byId.get(id)!, prompt: byId.get(id)!.explanationJp!, answer: 'cũ', acceptedVariants: ['cũ'] };
    const once = resolveListening(stored)!;
    assert.deepEqual(resolveListening(once), once, id);
    assert.equal(once.answer, byId.get(id)!.answer, id);
  }
});

test('Tuần 0: cả 5 cụm vẫn còn câu nghe', () => {
  for (const [a, b] of CLUSTERS) {
    assert.ok(listening.some((q) => q.lesson >= a && q.lesson <= b), `cụm ${a}–${b} hết câu nghe`);
  }
});

test('mc-read: đề bỏ ngoặc ngữ cảnh không bằng đáp án, và đúng 14 thẻ bị bỏ', () => {
  const read = questions.filter((q) => q.id.startsWith('mc-read-'));
  for (const q of read) {
    const bare = String(q.prompt).replace(/\[[^\]]*\]/g, '');
    assert.notEqual(bare, q.answer, q.id);
    assert.ok(containsKanji(bare), q.id);
  }
  const dropped = ['11-01', '11-02', '21-05', '21-08', '22-04', '27-05', '29-03', '32-05', '32-12', '33-12', '34-08', '34-50', '47-04', '50-24'];
  for (const k of dropped) assert.ok(!read.some((q) => q.id === `mc-read-vocab-${k}`), k);
  assert.equal(cleanDisplayWord('いる[子どもが〜]'), 'いる');
  assert.equal(cleanDisplayWord('お[酒]'), 'お[酒]');
});

test('gõ bằng IME ra chữ Hán: cả 45 câu có bản duyệt nhận câu nguồn, bác số sai và thiếu trợ từ', () => {
  const used = Object.entries(decisions).filter(([, e]) => !e.drop).map(([id]) => byId.get(id)!);
  assert.equal(used.length, 45);
  for (const q of used) {
    const kanji = stripFurigana(q.explanationJp!).replace(/[\[\]]/g, '');
    assert.ok(checkTextAnswer(kanji, q), `${q.id}: ${kanji}`);
    assert.ok(checkTextAnswer(kanji, resolveListening({ ...q, prompt: q.explanationJp!, answer: toKanaSentence(q.explanationJp!) })!), `${q.id} nháp`);
  }
  assert.ok(grade('listening-04-ima-nanji-1', '今9時半です'));
  assert.ok(!grade('listening-04-ima-nanji-1', '今8時半です'));
  assert.ok(grade('listening-07-agemasu-1', '友達にCDを貸しました'));
  assert.ok(!grade('listening-11-numerales-1', '外国人の学生が2ふたりいます'));
  assert.ok(grade('listening-11-numerales-1', '外国人の学生が2人います'));
  assert.ok(!grade('listening-11-numerales-1', '外国人の学生が3人います'));
  assert.ok(grade('listening-07-omision-particulas-2', 'お茶を、飲みませんか'));
  assert.ok(!grade('listening-07-omision-particulas-2', 'お茶、飲みませんか'));
});

test('listening-readings.ts chỉ import japanese.ts, kiểu dữ liệu và bản duyệt', () => {
  const source = readFileSync(new URL('./listening-readings.ts', import.meta.url), 'utf8');
  const specifiers = [...source.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(specifiers, ['../types/index.ts', './japanese.ts', '../data/n5/listening-readings.json']);
});

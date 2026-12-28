# Dữ liệu học và tiếng Nhật

Dữ liệu N5 nằm ở `web/src/data/n5/` (JSON, sửa trực tiếp): `lessons/` (bài, ngữ pháp, ví dụ, hội thoại, cover),
`vocab/` (từ vựng theo bài), `kanji/` (mỗi chữ một file), `verbs/`, `reference/` (bảng tham chiếu).
Dữ liệu N4 (từ bài 26) nằm ở `web/src/data/n4/`, cùng cấu trúc; quy chuẩn soạn, duyệt và các bước thêm bài: [`n4.md`](n4.md).
Ngữ pháp N5 và N4 viết theo cùng một luật: mục 3 và 4 của [`n4.md`](n4.md), test `web/src/lib/n4-content.test.ts` kiểm cả hai cấp.
Kiểu dữ liệu: `web/src/types/`. Đây là nội dung tự biên soạn cho mục đích cá nhân: sửa lỗi khi phát
hiện; không bịa số trang hay liên kết audio.

- Quy ước biên soạn và thuật ngữ: [`editorial-guide.md`](editorial-guide.md).
- Thống kê bộ dữ liệu và checklist đối chiếu (tùy chọn): [`manifest.md`](manifest.md).
- Bộ câu nghe mỗi ngày và bằng chứng phạm vi: [`dictation.md`](dictation.md).
- Kho câu Dịch phản xạ (mốc bài, từ khóa, cách sinh lại): [`translation.md`](translation.md).
- Bài Luyện đọc (soạn draft, kiểm, phát hành): [`reading.md`](reading.md).
- `drills.json`: câu kiểu sách của phần "Trợ từ & câu" (điền, ghép, xếp), đọc qua `lib/drills-data.ts`. Câu điền có thể kèm `situationVi`: tình huống hiện trước khi trả lời, chỉ nêu sự thật (vật ở đâu, ai nói với ai, câu đáp nhận được), không nêu từ hay quy tắc của đáp án; `cueVi` của từng ô chỉ hiện sau khi trả lời. `comprehension.json`: mục Nghe hiểu (văn bản hoặc lời thoại `lines`, câu hỏi chọn hoặc nhập số), đọc qua `lib/comprehension-data.ts`. Cả hai kiểm phạm vi bằng `drills-data.test.ts` / `comprehension-data.test.ts`.
- Năm kho `drills`, `dictation`, `comprehension`, `translation`, `reading` có mỗi cấp một file cùng schema: `data/n5/<kho>.json` và `data/n4/<kho>.json` (N4 rỗng cho tới khi có bài được duyệt). Mỗi kho chỉ được nhập JSON ở `lib/<kho>-data.ts` (dictation: `lib/dictation.ts`), nối N5 rồi N4 thành một mảng; id duy nhất xuyên cấp (`data-levels.test.ts`). Phần nào của bài N hiện ra ở Bài tập bài N do số câu thật quyết định (`lib/lesson-set.ts` `partCounts`); `data/part-index.json` là bản tóm tắt số câu theo bài cho màn không nạp kho, sinh bằng `node scripts/build-part-index.mjs` sau khi đổi kho (test báo lệch).
- `hanviet-guess.json` (ngay trong `web/src/data/`): `clues` là gợi ý đoán nghĩa cho từ bài 26 trở đi (mỗi phần chữ Hán trỏ tới một từ bài trước, dạng `bài:id`), `traps` là nghĩa dễ hiểu nhầm theo âm Hán Việt (không ngoặc kép, không dấu chấm). Đọc qua `lib/hanviet-guess.ts`, kiểm bằng `hanviet-guess.test.ts`.
- Nhân vật (canon, xưng hô, thêm nhân vật mới): [`characters.md`](characters.md). Đọc trước khi soạn hội thoại hay bài đọc.

## Tiếng Nhật

- Cú pháp furigana: `私[わたし]は 学生[がくせい]です`. Đọc/hiển thị qua `lib/japanese.ts` và component
  `Furigana`; không viết parser, regex hay bộ chuyển kana riêng.
- Ngoặc vuông không đứng sau chữ Hán là phần tùy chọn (`どこ[へ]も`, `[どうも]ありがとう`). `Furigana` tự hiện
  thành ngoặc tròn; chữ thường không qua `Furigana` (aria-label, giọng đọc) dùng `formatOptionalBrackets`.
- Dấu cách trong câu là điểm được phép xuống dòng khi hiển thị; giữ nguyên khi sửa dữ liệu.
- Hội thoại phải có dấu cách sau `。？！` nếu còn chữ phía sau; mỗi cụm trong `jp` giữa hai dấu cách dài tối đa 10 ký tự (bỏ furigana, đếm code point, tính cả dấu câu), `kana` ngắt cùng vị trí.
- Không bịa tiếng Nhật ở UI, mockup, test hay ví dụ: lấy từ các file trên và ghi rõ nguồn trong brief.
- Chấm đáp án chỉ chuẩn hóa những khác biệt được phép; không biến đáp án sai nghĩa thành đúng.
- Vai trong hội thoại lấy từ `characters.json`, giữ đúng canon và cách xưng hô ([`characters.md`](characters.md)).
- Hội thoại (`Lesson.dialogues`) chỉ dùng từ vựng và thể động từ đã học đến bài đó. `web/src/lib/dialogues.test.ts`
  kiểm bằng kuromoji (chỉ là devDependency); ngoại lệ ghi vào `ALLOWED` hoặc `UNUSED_EXPRESSIONS` kèm lý do.

## Ảnh trong dữ liệu

`Lesson.cover`, `VocabWord.illustration`, `GrammarPoint.illustration` (+ `illustrationCaption`) là
`IllustrationAsset` tùy chọn, gắn bằng `batch.mjs link` (`artwork/illustrations/README.md`). Không suy
URL ảnh từ id, từ hay số bài; không thêm ảnh placeholder.

## Audio

Người học tự nạp ZIP audio của giáo trình. Import phải kiểm tra manifest, hash và mapping track trước
khi thay dữ liệu cũ; xử lý thiếu file, hết quota và import lại. Không đưa audio nguồn vào bundle,
`public/` hay cloud sync.

Audio VOICEVOX tự tạo (câu Nghe mỗi ngày, hội thoại, bài đọc dạng đoạn văn và lời thoại nghe hiểu) là loại khác: mp3 tĩnh ở
`web/public/assets/audio/{dictation,dialogues,reading,reading-male,listening}/<id>.mp3`, chỉ mục id có file ở `data/n5/audio-index.json`
(sinh bằng lệnh xuất, không sửa tay). Ghi nguồn bắt buộc: danh sách `credits` hiện ở trang Cài đặt. Phát bằng
`playClip` trong `lib/audio-clip.ts`: câu không có trong chỉ mục hoặc file lỗi thì tự đọc bằng TTS trình duyệt.
Service worker cache-first `/assets/audio/` để nghe offline.

## Dữ liệu nét

Thứ tự nét kana (hiragana, katakana cơ bản và âm đục) và mọi kanji của app lấy từ KanjiVG
(https://kanjivg.tagaini.net), giấy phép CC BY-SA 3.0. Dữ liệu nằm ở `web/src/data/strokes/kana.json` và
`kanji.json`, sinh bằng script, không sửa tay. Script dừng nếu số nét KanjiVG lệch trường `strokes` của kanji.

## Script

Chạy ở root repo sau khi đổi dữ liệu tương ứng:

| Script | Khi nào |
|---|---|
| `node scripts/generate-kanji-index.mjs` | Thêm hoặc xóa file trong `kanji/` ở `n5/` hoặc `n4/` (sinh lại `data/kanji-index.ts`). |
| `node scripts/build-part-index.mjs` | Đổi nội dung năm kho (câu, mục, bài đọc, mốc mở). Sinh lại `data/part-index.json`. |
| `node scripts/build-translation.mjs [--level n5\|n4] [--out <file>] [--log-dir <thư mục>]` | Sinh kho Dịch phản xạ. `n4` đọc bài 1–50, chỉ giữ câu từ bài nguồn 26–50 đã có đề trong `data/n4/drills.json`, ghi `data/n4/translation.json`; thêm tên riêng, danh từ chức năng và mốc thể chia của N4 vào script khi bài cần. Chạy `n5` phải cho file y hệt bản đã commit. |
| `node scripts/build-reading.mjs check\|release <draft...> [--level n5\|n4] [--out <file>]` | Kiểm và phát hành Luyện đọc; `--level n4` kiểm theo bài 1–50 và ghi `data/n4/reading.json`. |
| `node scripts/enrich-vocab-verbs.mjs` | Đổi `verbs/verbs.json` hoặc động từ trong `vocab/` (điền thể động từ vào từ vựng). |
| `node scripts/build-strokes.mjs <thư-mục-kanji-của-kanjivg>` | Đổi danh sách kana, thêm/xóa kanji hoặc cập nhật KanjiVG. Thư mục chỉ cần SVG của chữ mới (tên file là mã Unicode 5 chữ số hex); chữ khác giữ nét cũ. Test parser: `node --test scripts/build-strokes.test.mjs`. |
| `node scripts/voicevox/build-audio.mjs <dialogues\|dictation\|reading\|reading-male\|listening> [--lessons 1-3]` | Tạo audio VOICEVOX (bật engine trước, script in hướng dẫn nếu chưa) và kiểm cách đọc so với furigana; ghi vào `.work/`. Nghe chép, đoạn văn và lời thoại nghe hiểu đọc cả kho N5 và N4. Nguồn `reading` (giọng nữ, giọng Mai) và `reading-male` (giọng nam, giọng thầy Mori) chỉ lấy bài `kind: 'passage'`, không lọc `--lessons`; `listening` là lời thoại `source.kind = 'lines'` trong `comprehension.json`, giọng theo `characters.json`, id `<itemId>-<n>`. Người học chọn giọng đoạn văn ở Cài đặt đọc, câu thiếu mp3 ở giọng đã chọn dùng giọng còn lại. Test: `node --test scripts/voicevox/*.test.mjs`. |
| `node scripts/voicevox/build-audio.mjs export` | Sau khi tạo hoặc tạo lại audio: đổi WAV đã duyệt (trừ `needs-review`) sang mp3 ở `web/public/assets/audio` và sinh lại `audio-index.json`. Cần ffmpeg (biến `FFMPEG` hoặc trên PATH), không cần engine. File đã xuất không bị xuất lại. |

Hội thoại dùng chung chỉ mục cho N5 và N4. Khi chỉ thu bổ sung một đợt, dùng thư mục riêng và
`--merge` để giữ clip và ghi nguồn của các đợt trước. Ví dụ cho N4:

```sh
node scripts/voicevox/build-audio.mjs dialogues --lessons 26-50 --out .work/n4/audio
node scripts/voicevox/build-audio.mjs export --from .work/n4/audio --merge
```

Sau đó chạy `pnpm check` và `pnpm test` trong `web/`.

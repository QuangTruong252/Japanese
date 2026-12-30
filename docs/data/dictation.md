# Tập câu Nghe mỗi ngày

`web/src/data/n5/dictation.json` là danh sách cho phép, rà ngày 2026-12-28 (bản đầu 2026-10-27 có
44 câu). Hiện có 218 câu nguyên văn, mỗi bài 1–25 có 7–11 câu của chính nó; không có tên riêng chưa học,
chữ số, ngoặc tùy chọn, ngoặc kép hoặc chữ Hán thiếu furigana. Câu ngoài danh sách chưa được dùng cho
bài nghe.

| Đã học đến | Câu đủ điều kiện | Câu mỗi ngày |
|---|---:|---:|
| Bài 1 | 9 | 5 |
| Bài 5 | 48 | 5 |
| Bài 10 | 96 | 5 |
| Bài 25 | 218 | 5 |

Hai nguồn: ví dụ ngữ pháp (`grammarId` + `exampleIndex`, kèm dấu vân tay mẫu ngữ pháp) và ví dụ từ
vựng `example` của `vocab/lesson-XX.json` (`vocabId`, không có dấu vân tay; test so lại câu và nghĩa với
nguồn). Câu thoại chưa là nguồn. Chọn câu dài 6–25 ký tự (bỏ furigana), một vế, không trùng sau khi bỏ
furigana và dấu cách. Khi có đủ năm bài khác nhau, bộ chọn lấy mỗi bài một câu trước khi lấy câu thứ hai
của cùng bài.

Luyện theo bài chọn theo `minimumLesson`: `l20-v-kotoba` lấy từ bài 20 nhưng có từ của bài 25 nên nằm ở bài 25.

Mỗi câu ghi vị trí nguồn, bản chụp câu Nhật và nghĩa Việt, dấu vân tay SHA-256
của mẫu ngữ pháp và giải thích, cùng các từ vựng đã kiểm. Mốc tối thiểu là
`max(bài nguồn, mốc từ vựng, mốc ngữ pháp/thể)`. Trong tập hiện tại, thể động từ
đều nằm trong hoặc trước mốc này. Các câu được đọc thủ công theo mẫu ngữ pháp;
không suy mốc bằng dò chuỗi con.

345 tham chiếu từ vựng giữ nguyên `word`, `kana`, `verbForms` của nguồn. Từ lặp
dùng mốc sớm nhất: chẳng hạn `ある` dùng bài 9 thay vì bản lặp ở bài 10.
Tham chiếu chọn theo đơn vị học và nghĩa trong câu (đeo/gọi `かける`, `出る` rời quán/chảy ra, `連れて来る/行く`), không lấy mảnh token hay mục sớm nhất cùng dạng; `東京` chưa có mục từ riêng nên câu có nó bị loại.
Tập không miễn tên người, địa danh hoặc từ lạ. Hai danh từ chức năng `こと`
và `とき` có căn cứ ở chính mẫu ngữ pháp bài 18 và 23.

`dictation.test.ts` kiểm câu/ nghĩa và mẫu nguồn còn đúng bản đã duyệt, từ vựng
không đổi, mốc sớm nhất, token nội dung và thể động từ bằng kuromoji. Kuromoji
chỉ chạy trong test, không vào ứng dụng. Kiểm token là hàng rào hồi quy hỗ trợ
người duyệt; nó không chứng minh toàn bộ từ nghĩa và ngữ pháp của câu mới.

Khi thêm hoặc sửa câu: đọc lại cả câu, đối chiếu từ vựng và thể ngữ pháp, cập
nhật bản chụp cùng phiên bản dữ liệu, rồi chạy `pnpm test` và `pnpm check` trong
`web/`. Không cập nhật dấu vân tay chỉ để làm test xanh mà bỏ bước rà phạm vi.

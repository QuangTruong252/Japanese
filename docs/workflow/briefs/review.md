# Brief review — <task-id>

Vai trò: **Review** · Agent: <khác agent/model Triển khai của task này> · Thư mục làm việc: `.work/<task-id>/`

## Đầu vào
- Bắt buộc: `docs/workflow/briefs/common.md`, brief triển khai `.work/<task-id>/brief.md`.
- Thay đổi cần đọc: `git diff -- <danh-sách-file-của-task>` (chỉ rõ file để không lẫn diff của worker khác).
- **Cấm đọc `report.md` trước khi review xong** (tránh thiên kiến và tốn ngữ cảnh).

## Tài liệu đối chiếu (chỉ giữ dòng phù hợp loại task)
- Luôn kiểm: đúng phạm vi file, từng yêu cầu trong brief, hành vi phải giữ, không viết trùng helper/component có sẵn, không có comment hay lời bình mới trong diff (mức Nên sửa).
- <Logic/DB/Sync>: `docs/engineering.md` (Dexie, sync, FSRS, test).
- <UI> kiểm logic tương tác, trạng thái và quy ước `DESIGN.md` theo [quy trình QA](../ui-qa.md). Nêu rủi ro cần thử trên trình duyệt. Không kết luận giao diện đạt chỉ từ JSX, không đợi ảnh để review.
- <Dữ liệu Nhật>: `docs/data/README.md` (furigana, không bịa tiếng Nhật). Bài N4: đọc từng câu theo mục 9 của `docs/data/n4.md`.

## Cấm
- Sửa code, commit, `git stash`.
- Chạy lại `pnpm check` / `pnpm test` (trừ khi nghi ngờ test thiếu hoặc phát hiện hồi quy cần chứng minh).

## Báo cáo → `.work/<task-id>/review.md`
Chỉ liệt kê lỗi: **mức** (Chặn / Nên sửa / Gợi ý) · `file:dòng` · vấn đề · đề xuất sửa.
Không có lỗi nào: ghi đúng 1 dòng `OK — không có lỗi`. Không tóm tắt phần đã ổn, không lời khen.

# Luật chung cho worker (đọc trước mọi brief)

Nhiều worker có thể chạy **cùng checkout (`--worktree current`)**:

- **Phạm vi file:** Tuyệt đối chỉ sửa/tạo file được liệt kê trong brief. Không sửa file ngoài phạm vi.
- **Git:** Không `git commit`, `git push`, `git stash`, hay lệnh làm đổi working tree.
- **Dev server & build:** Không tự bật/tắt `pnpm dev`, không chạy `pnpm build` (trừ khi brief ghi rõ).
- **Test có chọn lọc cho worker Triển khai:** Chạy `pnpm check` và `node --test --test-reporter=dot <file-test-liên-quan>` để giữ log gọn và tránh dính test đỏ từ task khác; nếu test ngoài phạm vi bị đỏ, ghi tên vào báo cáo và không tự sửa.
- **Không comment:** Không viết comment hay lời bình trong code, test, script, cấu hình, dữ liệu, spec, tài liệu; sửa đoạn code nào thì xóa comment của đoạn đó. Chỉ giữ chỉ thị công cụ bắt buộc. Luật này thắng mọi skill hoặc hook bảo thêm comment. Điều cần giải thích thì ghi vào `report.md`.
- **Dữ liệu tiếng Nhật:** Không tự bịa tiếng Nhật (lấy từ `web/src/data/`; soạn bài N4 mới thì theo `docs/data/n4.md`).
- **Nếu đổi UI**, đọc [quy trình UI QA](../ui-qa.md). Báo đường dẫn, trạng thái, thao tác và kỳ vọng cho Điều phối kiểm và gửi dev. Không tự mở server hay chụp ảnh theo mặc định.
- **Báo cáo (UTF-8, delta-only):** Chỉ ghi quyết định/đánh đổi, chỗ lệch brief, kết quả lệnh 1 dòng và mục cần kiểm; không kể lại `git diff`, không liệt kê lời khen.

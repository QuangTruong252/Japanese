# Luật chung cho worker (đọc trước mọi brief)

Nhiều worker có thể chạy **cùng checkout (`--worktree current`)**:

- **Phạm vi file:** Tuyệt đối chỉ sửa/tạo file được liệt kê trong brief. Không sửa file ngoài phạm vi.
- **Git:** Không `git commit`, `git push`, `git stash`, hay lệnh làm đổi working tree.
- **Dev server & build:** Không tự bật/tắt `pnpm dev`, không chạy `pnpm build` (trừ khi brief ghi rõ).
- **Test có chọn lọc:** Chạy `pnpm check` và `node --test --test-reporter=dot <file-test-liên-quan>` để giữ log gọn và tránh dính test đỏ từ task khác; nếu test ngoài phạm vi bị đỏ, ghi tên vào báo cáo và không tự sửa.
- **Code & dữ liệu:** Không viết comment trỏ tới tài liệu (`SPEC-xx`, `docs/...`). Không tự bịa tiếng Nhật (lấy từ `web/src/data/n5/`).
- **Báo cáo (UTF-8, delta-only):** Chỉ ghi quyết định/đánh đổi, chỗ lệch brief, kết quả lệnh 1 dòng và mục cần kiểm; không kể lại `git diff`, không liệt kê lời khen.

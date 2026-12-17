# Brief triển khai — <task-id>

Vai trò: **Triển khai** · Agent: <agent/model> · Thư mục làm việc: `.work/<task-id>/`

## Mục tiêu
<1–3 câu: thay đổi gì, vì sao.>

## Đọc trước
- Bắt buộc: `docs/workflow/briefs/common.md`, `AGENTS.md`.
- Chỉ giữ mục liên quan tới task:
  - <Logic/DB/Sync: `docs/engineering.md`>
  - <UI: [quy trình QA](../ui-qa.md), `DESIGN.md` §<mục>, mockup `design/<màn>/mockup-vN.png` (nếu có), code mẫu `web/src/components/...`>
  - <Dữ liệu Nhật: `docs/data/README.md`>

## Phạm vi file
- Được sửa: <danh sách đường dẫn>
- Được tạo: <danh sách hoặc "không">
- Mọi file khác: tuyệt đối không đụng.

## Thành phần / logic dùng chung có sẵn (Pha 1)
<Đường dẫn + chữ ký hàm/component/type cần `import` lại; bỏ trống nếu không có. Không tự viết bản trùng.>

## Hành vi phải giữ
<Từ bước khảo sát: link, trạng thái (mới/bình thường/nhiều việc/xong/đang tải/lỗi), dữ liệu hiển thị,
hook đang dùng. Giữ nguyên trừ khi mục Yêu cầu nói khác.>

## Yêu cầu
1. <yêu cầu cụ thể, kiểm được>
2. <…>

## Dữ liệu tiếng Nhật
<Đường dẫn file trong `web/src/data/n5/` và câu/từ được dùng; xóa mục này nếu task không đụng tiếng Nhật.>

## Nghiệm thu
- [ ] `pnpm check` pass (0 lỗi).
- [ ] `node --test --test-reporter=dot <file-test-liên-quan>` pass (thêm test hồi quy khi đổi logic).
- [ ] <tiêu chí riêng của task>

## Bàn giao UI cho Điều phối (bỏ nếu không đổi UI)
- Mỗi tình huống ghi route sâu nhất, tham số/tab, dữ liệu cần có hoặc fixture, thao tác và kết quả kỳ vọng.
- Nêu ảnh hưởng tới màn khác, giới hạn thiết bị, trạng thái chưa kiểm và khả năng ghi dữ liệu. Phân biệt route dự kiến với link đã chạy.
- Điều phối kiểm trên bản ghép và gửi link cho dev. Không đợi ảnh hoặc worker QA để bàn giao.

## Báo cáo → `.work/<task-id>/report.md` (tối đa ~20 dòng, delta-only)
File đã đổi · quyết định/đánh đổi · chỗ lệch brief + lý do · lệnh đã chạy + kết quả 1 dòng · mục "Bàn giao UI" (nếu đổi UI). Không kể lại `git diff`.

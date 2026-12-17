# Brief QA trình duyệt khi cần — <task-id>

Đọc [luật chung](common.md), [UI QA](../ui-qa.md) và [DESIGN §12](../../../DESIGN.md). Điều phối có thể tự kiểm theo cùng checklist. Dev trực tiếp duyệt UX.

## Điều phối điền trước khi giao

- Bản tích hợp và URL server đang chạy, phạm vi route, link từng trạng thái, profile thử và cách đặt lại.
- Thao tác, kết quả mong đợi, rủi ro, màn liên quan, thiết bị và theme cần kiểm.
- Mockup hoặc phản hồi của dev cần đối chiếu nếu có. Chỉ định ảnh khi thực sự cần.

## Thực hiện

1. Mở link trực tiếp, kiểm đúng route và dữ liệu. Thử luồng chính, kiểm lại lỗi theo mã phản hồi. Ghi cách tái hiện nếu thiếu trạng thái hoặc link hỏng.
2. Kiểm kỹ thuật theo mức rủi ro. Với luồng ghi dữ liệu, dùng profile thử riêng và phân biệt kết quả store giả với DB thật. Không thao tác trên tiến độ cá nhân.
3. Báo link dùng được cho Điều phối gửi dev kèm thao tác, kỳ vọng và giới hạn. Ảnh minh chứng nếu cần để trong thư mục tạm.

Không sửa code, tự bật/tắt server, build, commit, cập nhật design/ hay duyệt G2. Không tự chạy test của worker Triển khai.

## Báo cáo vào .work/<task-id>/qa.md

Ghi bản chạy, link đã thử, môi trường, kết quả và phần chưa kiểm. Mỗi lỗi ghi mức Chặn / Nên sửa / Gợi ý, vị trí, bước tái hiện, thực tế, kỳ vọng, bằng chứng nếu có. Khi đạt ghi rõ phạm vi đã kiểm.

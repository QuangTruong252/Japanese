# Tài liệu thiết kế MaiPace

Thư mục này lưu wireframe, mockup đã duyệt và tài liệu tham chiếu. Khi giao diện thay đổi, dùng [DESIGN.md](../DESIGN.md) làm chuẩn và gửi dev link theo [quy trình UI QA](../docs/workflow/ui-qa.md). Không cần chụp hay cập nhật ảnh sau triển khai khi đóng task hoặc release.

## Thiết kế tính năng

- [Lộ trình N4](lo-trinh/README.md) — Hai trạng thái G1, bố cục và quy tắc áp dụng giữa các màn.

## Danh mục tham chiếu v3

Bảng dưới ghi lại các màn và trạng thái của đợt duyệt mobile ngày 09/10/2026. Bản tablet và PC được duyệt ngày 23/10/2026. Tư liệu cũ có thể khác ứng dụng hiện tại.

| Thư mục | Route / trạng thái |
|---|---|
| `home/` | `/` — bình thường |
| `hoc/` | `/hoc` — đang học Bài 1 |
| `bai/` | `/hoc/1` — nội dung Bài 1 |
| `tu-vung/` | `/hoc/1/tu-vung` — chọn 10 từ |
| `tu-vung/mat-truoc/` | Thẻ đầu của phiên học từ, trước khi lật |
| `tu-vung/mat-sau/` | Cùng thẻ sau khi lật, chưa chấm khả năng nhớ |
| `luyen-tap/` | `/luyen-tap` — Bài 1, 15 câu |
| `on-tap/` | `/on-tap` — có mục đến hạn |
| `on-tap/diem-yeu/` | `/on-tap/diem-yeu` — chưa có mục bị quên |
| `phien/` | `/luyen-tap/phien` — phiên mới từ nút Bắt đầu, câu đầu chưa trả lời |
| `phien/on-tap/` | `/on-tap/phien` — câu đầu của phiên ôn |
| `tra-cuu/` | `/hoc/tra-cuu` — hub |
| `tra-cuu/kana/` | `/hoc/tra-cuu/kana` — Hiragana |
| `tra-cuu/kanji/` | `/hoc/tra-cuu/kanji` — tất cả chữ, không lọc |
| `tra-cuu/kanji-chi-tiet/` | `/hoc/tra-cuu/kanji/人` |
| `tra-cuu/dong-tu/` | `/hoc/tra-cuu/dong-tu` |
| `tra-cuu/bang/` | `/hoc/tra-cuu/bang` |
| `tra-cuu/bang-chi-tiet/` | `/hoc/tra-cuu/bang/demonstratives` |
| `ca-nhan/` | `/ca-nhan` — tiến độ Bài 1 |
| `ca-nhan/thong-ke/` | `/ca-nhan/thong-ke` — chưa có phiên luyện |
| `cai-dat/` | `/cai-dat` — chưa liên kết tài khoản |
| `cai-dat/audio/` | `/cai-dat/audio` — chưa nạp gói audio |

Các thư mục bổ sung của đợt tablet và PC gồm `ngu-phap/`, `luyen-viet/phien/` và `hoi-thoai/`.

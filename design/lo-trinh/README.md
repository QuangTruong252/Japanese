# Lộ trình · Thiết kế G1

Hướng thiết kế đã duyệt ngày 17/12/2026. Hai ảnh mobile 390 × 844 @2x là mốc đối chiếu cho trang Lộ trình. Các màn cùng tính năng kế thừa quy tắc bên dưới. Dùng [DESIGN.md](../../DESIGN.md) cho token, thành phần và hành vi chung, [spec 04](../../docs/roadmap/spec/04-today.md) cho điều hướng và trạng thái.

| Tổng quan | Mở chặng đầu |
|---|---|
| [![Bốn chặng](mockup-v1-overview.png)](mockup-v1-overview.png) | [![Chi tiết chặng](mockup-v1-expanded.png)](mockup-v1-expanded.png) |

## Cách nhận ra cùng một bộ màn

Mỗi trang trả lời một câu hỏi. Dòng chữ lớn nhất cho biết người học đang ở đâu. Màu đỏ son dẫn mắt đến việc cần làm. Mọi chi tiết chưa cần để quyết định được mở theo yêu cầu.

| Thành phần | Cách dùng nhất quán |
|---|---|
| Khung trang | Giữ AppNav, logo, tìm kiếm, hồ sơ và 5 mục hiện có. Trang con có BackLink bên trái, tối đa một thao tác phụ bên phải. Không vẽ lại thanh điều hướng theo ảnh. |
| Chữ | Noto Serif cho tiêu đề trang và tên chặng. Be Vietnam Pro cho mô tả, số, nút, nhãn. Dùng thang chữ ở DESIGN §3, tên chặng cỡ text-lg semibold. Căn trái. Số liệu cùng vai trò căn cùng cột. |
| Màu | background giấy ngà, foreground mực ấm, card và border nhẹ. primary cho mốc hiện tại, viền chọn và nút chính. accent cho nhãn tuần. Dùng token dark hiện có. Kèm số, dấu tích hoặc nhãn cho trạng thái. |
| Tranh | Một cụm sách, trà và hoa màu nước cạnh tiêu đề bản đồ. Mỗi chặng một tranh nhỏ đúng chủ đề, cùng tỉ lệ và vị trí. Ưu tiên chữ nếu thiếu chỗ. Không lặp tranh đầu trang ở form, sheet và phiên học. |
| Khoảng cách | Theo DESIGN §5. Lề mobile 16 px, khoảng giữa các hàng 8 px, giữa nhóm 32 px. Canh mốc số với tâm phần đầu thẻ. Chừa vùng chạm tối thiểu 44 px và chỗ cuộn phía trên thanh dưới. |
| Điểm nhấn | Tổng quan nhấn mốc hiện tại và cờ đích. Khi mở chi tiết, nút hành động là điểm nhấn chính. Một nút đặc trong vùng quyết định, thao tác phụ nhẹ hơn. |

## Bản đồ

1. **Định hướng.** Hàng quay lại Hôm nay và Cấu hình. Tiêu đề “Lộ trình JLPT N4”, nhãn “Tuần 1/48” riêng phía dưới. Tuần là vị trí trong lịch. Phần trăm hoàn thành thuộc Tiến độ.
2. **Bốn chặng.** Đường dọc mảnh nối mốc 1–4. Mỗi thẻ có tranh trái, tên và phạm vi xếp dọc, chevron phải. Mốc hiện tại tô đỏ, viền thẻ cùng màu. Không lặp “Chặng 1”, “Đang học” hoặc ngày thi thử trong thẻ đóng.
3. **Chi tiết.** Chạm cả hàng để mở hoặc đóng. Chỉ mở một chặng. Giữ nguyên chiều cao phần đầu và các chặng khác dù ảnh mở rộng có vẻ nén hơn. Cho cuộn tự nhiên. Tách lịch tuần, thi thử và hành động thành các hàng riêng. Dùng icon cho loại thông tin và đặt ngày ở cột phải. Giữ mốc hiện tại khi xem chặng khác.
4. **Đích.** Cờ nhỏ cuối đường nối, nhãn “Ngày thi dự kiến” và ngày ở dòng riêng. Chỉ thay nhãn khi ngày đã được xác nhận.

## Áp dụng sang màn khác

| Màn | Ưu tiên hiển thị | Mở khi cần |
|---|---|---|
| Hôm nay | TornCard cho việc tiếp theo, phút còn lại, một CTA. Tiến độ ngày nằm cạnh nhóm việc | Lộ trình, việc bù, ôn thêm |
| Cấu hình | Mỗi thông số có nhãn riêng trên nhóm lựa chọn. Hủy và Lưu ở cuối | Giải thích tác động tới lịch |
| Tuần | Tuần và bài, dải 7 ngày, danh sách việc của ngày chọn | Đánh giá, nhiệm vụ chưa đạt |
| Ngày bận | Thời gian còn lại, việc giữ và việc dời, ngày nhận | Cách phân bổ và việc chưa có chỗ nếu phát sinh |
| Tiến độ và thi thử | Kết quả chính, điểm yếu theo nhóm | Từng lỗi, bằng chứng và cách luyện |

## Ràng buộc khi triển khai

- Không ghép thứ, ngày, tuần, bài và số việc vào cùng dòng. Giữ nguyên cụm “Bài 13–25”, “15 phút”, ngày tháng. Nếu thiếu chỗ, chuyển nhóm phụ xuống dòng có chủ đích. Với 4 lựa chọn thời gian, dùng 2×2 khi không đủ 4 ô đều nhau.
- Nút mở chặng dùng aria-expanded, aria-controls và hỗ trợ bàn phím. Đánh dấu mốc hiện tại bằng aria-current="step". Focus ở nút vừa bấm khi thu gọn. Không lồng nút trong nút.
- Dưới lg dùng một cột. Từ lg dùng BookSpread với bản đồ bên trái, chi tiết bên phải. Thứ tự đọc và hành động giữ nguyên. Đây là hướng triển khai màn rộng, chưa có mockup riêng.
- Kiểm 360 và 390 px cả hai trạng thái, có chữ lớn và theme tối. Soát từng dòng lẻ, số bị tách, hàng lệch tâm, thẻ co và nút bị che. Kiểm hồi quy rộng theo [UI QA](../../docs/workflow/ui-qa.md).
- Trước khi code, đối chiếu kho tranh, icon và font thật. Ảnh mockup là tham chiếu bố cục. Dùng asset riêng đã duyệt, không cắt ảnh màn hình làm UI. Không cần dựng HTML preview hay lưu ảnh sau triển khai.

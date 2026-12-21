# Lộ trình cá nhân trong MaiPace

Bản đề xuất v1 · 17/12/2026 · Dùng để chia brief và nghiệm thu. Các màn, URL có tham số roadmap và API dưới đây là thiết kế dự kiến. Chưa có bản chạy để nghiệm thu.

**Mục tiêu** — Mở Hôm nay, biết việc quan trọng nhất, vào đúng nội dung bằng một lần bấm, tiếp tục được sau khi thoát và biết mình còn cách mục tiêu tuần bao xa. Người học tự đặt nhắc giờ trên iPhone. App không xin quyền thông báo, lập lịch, đồng bộ nhắc học hay xử lý trường giờ nhắc trong JSON.

## Thiết kế đã duyệt

[Bộ quy tắc giao diện và mockup G1](../../../design/lo-trinh/README.md) áp dụng cho mọi worker làm UI Lộ trình. Trang Lộ trình mặc định mở bản đồ. Cấu hình và lịch tuần có điểm vào riêng. Các bản thử trong .work/ không thay thế thiết kế đã duyệt.

## Đọc theo vai trò

| Tài liệu | Quyết định chính |
|---|---|
| [00 · Hợp đồng chung](00-contract.md) | Nguồn sự thật, kiểu dữ liệu, API, lưu trữ, phiên bản |
| [01 · Bắt đầu và lịch 48 tuần](01-plan.md) | Nhập lịch, kiểm tra đầu tuần 1, điều kiện mở nội dung, mốc thi |
| [02 · Lập kế hoạch ngày](02-daily.md) | Ngân sách, bài mới, phụ thuộc, phân bổ lại |
| [03 · Ôn cách quãng và phiên học](03-study.md) | FSRS, tập từ được giao, ghi nhận và tiếp tục phiên |
| [04 · Hôm nay và xem lịch](04-today.md) | Wireframe, điều hướng, trạng thái UI |
| [05 · Ngày bận và học bù](05-recovery.md) | Trễ lịch, bản xem trước, dời việc có kiểm soát |
| [06 · Tiến độ và tự kiểm tra](06-progress.md) | Đo tiến độ, đánh giá tuần, đọc hiểu và củng cố |
| [07 · Thi thử và lỗi sai](07-exams.md) | Ghi kết quả, phân tích và luyện lại |
| [08 · Chia việc](08-delivery.md) | Wave, file owner, mock, kiểm thử, điều kiện release |
| [09 · Dev tự QA](09-dev-qa.md) | Preview và link theo trạng thái riêng của Lộ trình |
| [10 · Kiểm tra đầu tuần 1](10-week0.md) | Kiểm tra bài 1–14 theo phần cốt lõi, ôn theo kết quả từ thứ Hai đến thứ Bảy của tuần 1 |

## Cắt release theo hành trình dùng được

- **R1 · Học được một tuần thật.** Đăng ký, xem 48 tuần, học và ôn đúng tập mục tiêu N5, tự xác nhận việc ngoài app, tiếp tục sau reload, xử lý ngày bận và dời thủ công, tổng kết tuần, sao lưu/khôi phục. Bắt buộc chạy xuyên tuần 1 và thử tuần có bài 16. Các tuần chưa có học liệu vẫn dùng được dạng lịch và tự ghi nhận.
- **R2 · Điều chỉnh theo năng lực.** Kiểm tra đầu tuần 1 có bài kiểm tra, gợi ý học bù nhiều ngày, đọc sớm, thống kê trí nhớ và luyện điểm yếu, ghi kết quả thi thử. Có thể viết song song với R1 sau khi chốt hợp đồng, bật riêng khi đủ dữ liệu và QA.
- **Luồng học liệu riêng.** Biên soạn và duyệt N4 trước khi bật học trong app cho từng bài. Không phụ thuộc việc hoàn thành cả 25 bài mới phát hành R1. Không tự sinh nội dung tiếng Nhật từ mô tả lịch.
- **Để sau.** Đồng bộ tiến độ roadmap qua tài khoản, nhập deck Anki, lịch hai chiều độc lập, tự chấm phát âm, mô phỏng kỳ thi đầy đủ. FSRS và đồng bộ phiên hiện có tiếp tục hoạt động.

## Giả định để triển khai

Một lộ trình đang hoạt động trên thiết bị, theo lịch cá nhân Asia/Bangkok. Lịch nguồn từ [plan.json](../jlpt-n4-2027-full/plan.json), 04/01–05/12/2027, ngày thi dự kiến. Người học có thể dùng app bình thường khi không tham gia. Các ngưỡng thời gian, số từ, ngưỡng học bù là mặc định thử nghiệm, cần xem lại sau hai tuần sử dụng. Áp dụng [UI QA toàn dự án](../../workflow/ui-qa.md) với [các tình huống Lộ trình](09-dev-qa.md).

**Đo hiệu quả sau hai tuần** bằng nhật ký cục bộ và hỏi trực tiếp dev. Có vào đúng việc bằng một lần bấm không, có hôm nào báo xong sai, phải tự tìm lại từ, mất tiến độ hoặc bị giao trùng không, chênh lệch giữa phút ước tính và thực học ở đâu? Không thêm dịch vụ analytics.

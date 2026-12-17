# 04 · Hôm nay và xem lịch

[Hợp đồng](00-contract.md) · W5 · R1. Theo [DESIGN.md](../../../DESIGN.md), dùng PaperKit, một TornCard chính, giữ AppNav hiện tại. Không tạo tab điều hướng thứ sáu.

## Điểm vào

- / khi chưa đăng ký giữ dashboard hiện tại và thêm liên kết nhỏ “Khám phá lộ trình N4”. Khi đã tham gia, thay hành động chính bằng việc kế tiếp. Giữ lối truy cập Cách luyện, nháp khác, phần bài và ôn tự do. Tránh hai khối cùng báo ôn đến hạn. Không dùng batchCount === 0 để kết luận cả ngày hoàn thành.
- /lo-trinh mở tuần hiện tại. /lo-trinh?tuan=1&ngay=2027-01-04 mở một ngày, URL chia sẻ chỉ chứa tuần và ngày. Ngày hợp lệ quyết định tuần, sửa URL nếu mâu thuẫn. Ngoài lịch thì báo và đưa về hôm nay. Duyệt tương lai chỉ xem trước. Xem quá khứ mở kết quả, việc tồn có nút xếp bù.
- /lo-trinh/bat-dau theo [01](01-plan.md). /lo-trinh/tuan/1/tong-ket theo [06](06-progress.md). Mở từ Cá nhân bằng liên kết. Khi back giữ tuần, vị trí cuộn và focus.

## Wireframe chữ, ví dụ

~~~
Hôm nay                                  Xem lịch
Tuần 1/48 · Bài 13               1/3 việc đã xong

┌──────────────────────────────────────────────┐
│ Học từ vựng bài 13                           │
│ Đã luyện 7/15 từ · còn khoảng 19 phút        │
│ [Tiếp tục học]                               │
└──────────────────────────────────────────────┘

Kế hoạch hôm nay                       Đổi thời gian
✓ Ôn đến hạn                       Đã luyện 20 mục
◉ Từ vựng                                   7/15
○ Luyện kanji                     Sau khi học từ
Ôn thêm · còn 4 mục đến hạn

Tuần này       T2  T3  T4  T5  T6  T7  CN
Học bù · 1 việc cần xếp lịch
~~~

~~~
Lộ trình N4                         Cài đặt
Ngày thi dự kiến · 05/12/2027
[Tuần trước]   Tuần 1/48   [Tuần sau]
Bài 13 · 04–10/01              Xem 4 giai đoạn
T2   T3   T4   T5   T6   T7   CN
Thứ Hai · 3 việc bắt buộc · 60 phút
Danh sách công việc và trạng thái
[Đánh giá tuần]                  [Về hôm nay]
~~~

## Tương tác

CTA ưu tiên tiếp tục phiên roadmap đang dở, sau đó việc bắt buộc khả dụng đầu tiên theo [02](02-daily.md). Bấm hàng để xem mục tiêu, nội dung, cách tính xong và nút bắt đầu. Việc ngoài app mở hướng dẫn và xác nhận. Không yêu cầu tick lại việc đã tự ghi. Nháp không thuộc roadmap hiện riêng. Chưa đủ điều kiện thì hiển thị lý do cùng hành động tháo gỡ.

| Trạng thái | Hiển thị và hành động |
|---|---|
| Đang tải, lỗi đọc | Skeleton giữ bố cục, sau lỗi có Thử lại. Không thoáng báo hoàn thành |
| Đang học | Tiếp tục đúng việc, số mục đã lưu và ước tính phần còn lại |
| Xong | “Đã xong kế hoạch hôm nay”, tổng kết và Ôn thêm nếu còn thẻ |
| Dời bớt | “Đã xong phần đã chọn”, còn bao nhiêu việc chuyển và ngày nhận |
| Còn việc blocked hoặc chưa xếp | “Cần xử lý”, mở chi tiết thay vì CTA học sai |
| Nghỉ hoặc tạm dừng | Nghỉ, tự ôn, xem lịch hoặc tiếp tục lộ trình |
| Nhiều việc | Hiện việc chính và 3 hàng đầu, mở rộng có số còn lại, giữ mục đang dở thấy được |
| Thiếu nguồn | Học ngoài app hoặc thử tải lại theo loại lỗi. Không hiện phần trăm giả |

Số phút còn lại của một việc theo mục = ceil(minutes × số chưa làm / tổng được giao). Manual giữ nguyên dự toán đến khi xác nhận. Tách phút đã học thật. Đổi ngày khi focus lại phải giữ nháp và cho biết đang tiếp tục việc của hôm qua.

**Nghiệm thu** — Từ / một lần bấm vào đúng phiên khi không có xung đột. Tab, Enter, focus khi quay lại, nhãn đọc màn hình cho trạng thái, không chỉ dùng màu. Không cắt số tiến độ ở 360 px với chữ dài. Kiểm cả sáng/tối, màn rộng, giảm chuyển động và dữ liệu lỗi. Xem [link bàn giao](09-dev-qa.md).

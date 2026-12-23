# 04 · Hôm nay và xem lịch

[Hợp đồng](00-contract.md) · W5 · R1. Theo [DESIGN.md](../../../DESIGN.md) và [thiết kế G1](../../../design/lo-trinh/README.md). Dùng PaperKit, giữ AppNav hiện tại. TornCard dành cho việc tiếp theo trên Hôm nay. Không tạo tab điều hướng thứ sáu.

## Điểm vào

- / khi chưa đăng ký giữ dashboard hiện tại và thêm liên kết nhỏ “Khám phá lộ trình N4”. Khi đã tham gia, thay hành động chính bằng việc kế tiếp. Giữ lối truy cập Cách luyện, nháp khác, phần bài và ôn tự do. Tránh hai khối cùng báo ôn đến hạn. Không dùng batchCount === 0 để kết luận cả ngày hoàn thành.
- /lo-trinh mở bản đồ tổng quan. Chạm mốc để mở chi tiết và chọn “Xem tuần 1” để vào lịch. /lo-trinh?tuan=1 mở lịch tuần tương ứng. /lo-trinh?tuan=1&ngay=2027-01-04 mở một ngày. Ngày hợp lệ quyết định tuần, sửa URL nếu mâu thuẫn. Ngoài lịch thì báo và đưa về hôm nay. Duyệt tương lai chỉ xem trước. Xem quá khứ mở kết quả, việc tồn có nút xếp bù.
- /lo-trinh/cau-hinh mở trang cấu hình riêng từ bản đồ hoặc đăng ký. Hủy không ghi dữ liệu. Lưu trở lại màn nguồn. Tách khỏi “Đổi thời gian” chỉ áp dụng cho hôm nay theo [05](05-recovery.md).
- /lo-trinh/bat-dau theo [01](01-plan.md). /lo-trinh/tuan/1/tong-ket theo [06](06-progress.md). Mở từ Cá nhân bằng liên kết. Khi back giữ tuần, vị trí cuộn và focus.

## Bản đồ và cấu hình

Hiển thị 4 chặng lấy từ plan.phases. Chặng hiện tại tính theo tuần lịch. Với chặng hiện tại, mở đúng tuần đang học. Với chặng khác, mở tuần đầu chặng. Cho đổi tuần từ lịch, khi quay lại giữ chặng đã mở và vị trí cuộn. Khi tạm dừng, hiện trạng thái thay nhãn tuần và cho tiếp tục trong Cấu hình. Trước ngày bắt đầu hoặc đã kết thúc, không đánh dấu giả chặng đang học.

| Mốc | Tên | Dòng phụ | Khi mở |
|---|---|---|---|
| 1 | Hoàn thành N5 | Bài 13–25 | Tuần 1–13, thi thử N5 |
| 2 | N4 phần 1 | Bài 26–38 | Tuần 14–26, thi thử một phần |
| 3 | N4 phần 2 | Bài 39–50 | Tuần 27–39, tổng ôn và thi thử |
| 4 | Luyện đề | 1–2 đề mỗi tuần | Tuần 40–48, thi thử và tuần thi |

Ngày mốc và tuần lấy từ lịch đang áp dụng. Tách từng mốc thành hàng riêng. Đọc ngày thi và cờ dự kiến từ enrollment hoặc plan khi xem trước. Không ghi tiến độ khi mở chặng.

Cấu hình gồm mốc bắt đầu theo [01](01-plan.md), giới hạn từ mới mỗi ngày, thời lượng ngày thường và thứ Bảy, tạm dừng hoặc tiếp tục. Khi đã đăng ký, mốc bắt đầu chỉ đọc để giữ lịch sử. Thay đổi định mức áp dụng cho ngày chưa giao, không xóa nháp hay tự dời ngày thi. Lỗi lưu giữ chỉnh sửa, cho thử lại.

## Wireframe Hôm nay và lịch tuần

~~~
Chào buổi chiều                          Lộ trình

┌──────────────────────────────────────────────┐
│ / Hôm nay /                      [loa][tranh]│
│ Bài 13 · tên bài                             │
│ Câu tiếng Nhật của ngày                      │
│ Nghĩa tiếng Việt                             │
│ ──────────────────────────────────────────── │
│ Học từ vựng bài 13                           │
│ Còn khoảng 19 phút                           │
│ [Tiếp tục học]                               │
└──────────────────────────────────────────────┘
Phiên đang dở · Câu 2/20

Việc hôm nay  1/3                      Đổi thời gian
✓ Ôn đến hạn                       Đã luyện 20 mục
◉ Từ vựng                                   7/15
○ Luyện kanji                     Sau khi học từ
Ôn thêm · còn 4 mục đến hạn

Tuần này       T2  T3  T4  T5  T6  T7  CN
Học bù · 1 việc cần xếp lịch
~~~

Thẻ dùng chung khung với trang chủ của người chưa đăng ký; từ tablet, tranh nằm ở nửa phải. Trước ngày bắt đầu, việc chính trong thẻ là ôn thẻ đến hạn, rồi việc đầu tiên của gợi ý tháng 12, rồi bài đang học. Hôm nay không ghi số phút ôn vì màn Ôn tập tính phút theo lượt. Bản thử không đọc dữ liệu học nên dùng thẻ giấy không tranh.

~~~
‹ Lộ trình
[Tuần trước]   Tuần 1/48   [Tuần sau]
Bài 13                                  04–10/01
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

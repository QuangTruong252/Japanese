# 09 · Preview và tình huống QA Lộ trình

Áp dụng [UI QA toàn dự án](../../workflow/ui-qa.md). Các URL dưới đây là thiết kế dự kiến, chưa có bản chạy. Điều phối chỉ gửi dev link đã xác minh trên bản tích hợp.

## Link mở đúng tình huống

Q và I cung cấp trang mục lục [/lo-trinh/preview](http://localhost:3000/lo-trinh/preview) chỉ cho môi trường phát triển. Mỗi thẻ có tên, tình trạng, nút mở lại từ đầu, sao chép link và mô tả dữ liệu. Link sau là **mẫu dự kiến**, chưa chạy được trong phiên bản hiện tại. Khi bàn giao thật thay origin bằng URL dev truy cập được và bỏ các case chưa có.

| Ưu tiên | Link mẫu | Dev thử gì | Kỳ vọng |
|---|---|---|---|
| A | [Bắt đầu](http://localhost:3000/lo-trinh/bat-dau?scenario=start) | Xem tuần 1, quay lại, xác nhận | Biết rõ bắt đầu bài nào, chưa lưu trước xác nhận |
| A | [Bản đồ](http://localhost:3000/lo-trinh?scenario=normal) | Mở chặng 1, vào tuần 1, quay lại | Giữ chặng đang xem, không co các thẻ còn lại |
| A | [Cấu hình](http://localhost:3000/lo-trinh/cau-hinh?scenario=normal) | Đổi giới hạn, Hủy rồi Lưu | Hủy giữ giá trị cũ, Lưu không đổi lô đã giao |
| A | [Hôm nay](http://localhost:3000/?scenario=normal) | Bấm hành động chính | Đúng 20 mục ôn, 4 mục thêm tách riêng |
| A | [Học dở 7/15](http://localhost:3000/?scenario=resume) | Tiếp tục, học 1 từ và reload | Mở mục thứ 8, sau lưu còn 7 |
| A | [Chỉ có 15 phút](http://localhost:3000/?scenario=busy&panel=budget) | So lịch trước/sau, hủy rồi áp dụng | Thấy chính xác phần dời và ngày nhận |
| A | [Trễ ba ngày](http://localhost:3000/?scenario=late&panel=recovery) | Xem phương án bù | Không bị ép học cả ba ngày một lúc |
| B | [Hết thẻ ôn](http://localhost:3000/?scenario=empty) | Bắt đầu học | Vào việc mới, không mở phiên rỗng |
| B | [Xong việc chính](http://localhost:3000/?scenario=done) | Xem việc tùy chọn | Vẫn báo xong |
| B | [Ngày nghỉ](http://localhost:3000/?scenario=rest) | Mở tuần | Không có cảnh báo thiếu việc |
| B | [Tự kiểm tra](http://localhost:3000/lo-trinh/tuan/1/tong-ket?scenario=week) | Xếp hai mục chưa đạt | Không mất khi quay lại |
| B | [Bài 26](http://localhost:3000/lo-trinh?tuan=14&ngay=2027-04-05&scenario=external) | Thử học ngoài app | Không vào route N5 sai |
| B | [Hai đề liền nhau](http://localhost:3000/lo-trinh?tuan=46&ngay=2027-11-21&scenario=mock) | Chuyển ngày 20 và 21 | Hai kết quả riêng |
| B | [Lỗi lưu](http://localhost:3000/?scenario=error) | Thử lại | Không mất dữ liệu, không nhân đôi |

## Điều kiện để link đáng tin

- URL thật cho trạng thái xem được không cần seed. Trường hợp phụ thuộc IndexedDB dùng scenario trong danh sách cho phép, ánh xạ fixture [08](08-delivery.md) và đồng hồ cố định. Không mang thông tin tài khoản, token, dữ liệu học thật hoặc payload tùy ý trong URL. Panel chỉ nhận giá trị được hỗ trợ.
- Preview dùng cùng component và logic với app. Cách ly **toàn bộ** nguồn ghi gồm reviewItems, nháp, settings, backup và sync. Dùng provider thử nghiệm với bộ nhớ riêng theo tab và sessionStorage có namespace cho reload, không dùng DB thật. Nếu runner chưa cách ly được, chặn chuyển sang runner thật, ghi rõ chỉ xem giao diện. Không dùng seed.js trên profile cá nhân. Khi cần chứng minh ghi DB thật, Điều phối dùng profile thử riêng.
- Banner “Dữ liệu thử” luôn thấy được, có Đặt lại và Thoát. Link mới mở tab mới bắt đầu từ fixture. Điều hướng và reload giữ phiên của tab, nút Đặt lại chỉ xóa namespace thử. Không ghi vào lịch sử học thật khi quay lại. Scenario lạ báo lỗi. Production không nạp fixture, không cho bật preview qua query và không để route thử hoạt động.

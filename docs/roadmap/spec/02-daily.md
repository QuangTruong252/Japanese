# 02 · Lập kế hoạch ngày

[Hợp đồng](00-contract.md) · W2 · R1. Hàm thuần, cùng đầu vào trả cùng thứ tự, không ghi dữ liệu. Mọi số mặc định sau đây đều là cấu hình v1.

## Vòng đời

1. load theo ngày địa phương. Nếu đã có bản giao, dùng lại. Nếu chưa có, lấy template, phần việc dời đến, catalog, kết quả đã lưu và hàng đợi thật. Chờ đủ dữ liệu, không diễn giải loading là 0 thẻ.
2. Ngân sách mặc định bằng totalMinutes nguồn. Trong tuần học bài, dùng weekdayMinutes từ thứ Hai đến thứ Sáu và saturdayMinutes cho thứ Bảy. Nếu thấp hơn lịch nguồn, dùng quy tắc ưu tiên và xem trước phần chưa xếp theo [05](05-recovery.md). Dư thời gian không tự tăng chỉ tiêu. Việc tùy chọn hiện riêng. Ngày nghỉ không tạo nghĩa vụ ôn, vẫn mở được ôn tự do. Giữ nguyên ngày thi, thời lượng đề và ngày chuẩn bị. Không tự chia đề thành nhiều ngày.
3. Ưu tiên nháp đang làm, việc có hạn cố định, ôn đến hạn, việc bù đã nhận, việc chính hôm nay và cuối cùng việc thêm. Tôn trọng prerequisite trước khi sắp. Hòa thứ tự dùng vị trí nguồn rồi ID. Nếu tổng vượt ngân sách, giữ phần bắt buộc chưa xếp trong danh sách cần quyết định, không cắt mất.
4. Tạo lô ôn theo [03](03-study.md). Thời gian thừa không tự tăng quota. Nếu không có thẻ, loại task khỏi mẫu số, hiện lý do trong chi tiết. Số đến hạn tăng sau khi đã giao chỉ hiện ở “Ôn thêm”.
5. Phân bổ từ theo quy tắc dưới đây. Chọn kanji tương ứng sau khi đã xác định từ, gộp chữ trùng và loại chữ thiếu nguồn. Mẫu câu, hội thoại dùng đúng bài. Cho xem trước việc phụ thuộc, ghi lý do khóa và liên kết đến việc trước.
6. ensureDay lưu một lần gồm việc, các ID thực tế, ngân sách và phiên bản. Chỉ lập lịch hôm nay, ngoại trừ phần đã dời sang tương lai có chỗ giữ trước. Khi tới ngày, hợp nhất phần giữ trước theo ID. Không ghi tiến độ khi chỉ duyệt tuần. Khi đổi mức thời gian, dùng [05](05-recovery.md).

## Phân bổ từ

- Giữ thứ tự catalog của bài. Loại target đã có reviewItem hoặc đã giữ chỗ ở việc khác. Không coi đã vào lịch là đã thành thạo. Phần từ giao trước đó chưa xong vẫn thuộc việc gốc. Từ đã học tự do trước khi tạo ngày chuyển sang diện ôn theo dueAt.
- Hạn mức = min(giới hạn roadmap mặc định 15, quota mới còn lại từ settings, số từ còn, sức chứa thời gian). Dùng quota thật của app, không nạp thêm 15 khi đã hết giới hạn chung. R1 dự toán 35 phút cho 15 từ, sức chứa = floor(phút dành từ × 15 / 35). Phút dự kiến làm tròn lên. Khi tồn ôn vượt 2 lô ngày thì tạm dừng nạp mới, khi vượt 1 lô giảm một nửa làm tròn xuống. Cảnh báo và cho xem phần chờ.
- Hai buổi từ thứ 2 và 3 là hai khoảng ưu tiên. Nếu còn từ, gợi ý thêm thứ 4–6, sau đó buổi bù. Không tự lấy hết thời gian luyện kỹ năng khác. Hiện rõ hoạt động nào bị rút ngắn hoặc dời, cần người học xác nhận. Mỗi phần phát sinh giữ originId của đợt nguồn. Khi nguồn đã hết từ, giải phóng thời gian, gợi ý luyện đọc hoặc nghỉ.
- Để chia đều khi vừa sức, đặt mục tiêu mỗi buổi bằng ceil(số từ còn / số buổi từ ưu tiên còn lại), chặn bởi hạn mức. Số từ vượt hai buổi giữ ở danh sách chờ của tuần, gắn với originId buổi thứ Ba, không bị mất khi chuyển tuần. Không tự ghép bài sau khi còn dở mà không báo.
- Ví dụ bài 13, ngay khi xem kế hoạch tuần đã thấy “Còn 1 từ cần xếp · khoảng 3 phút”. Sau buổi thứ Ba, đề xuất thêm 3 phút vào thứ Tư hoặc chọn buổi bù. Nếu đồng ý, giữ chỗ đúng ID trong ngày nhận và kiểm lại quota khi bắt đầu. Nếu chưa chọn, vẫn báo còn 1 từ ở tiến độ tuần. Không tự đánh xong cả bài khi đã luyện 30/31 từ.
- Nguồn N4 chưa có catalog dùng việc thủ công đúng thời lượng, không bịa số từ hoặc mục tiêu.

## Ca kiểm thử chuẩn

| Dữ liệu | Kỳ vọng |
|---|---|
| Bài 13 có 31 từ, đủ quota, không tồn | 15 + 15, còn 1 từ để xếp bù. Nếu chọn cap 16 vẫn phải đủ thời gian cho 16 từ |
| Bài 16 có 52 từ | Hai ngày đầu tối đa 30, 22 còn lại có phương án và tổng phút minh bạch |
| Bài 25 có 17 từ | 9 + 8 khi đủ điều kiện |
| Đã học 9/31 từ trước tuần, không còn quota hôm nay | 22 còn trong kế hoạch, 0 từ mới được giao hôm nay |
| Reload sau 7/15, quota mới thay đổi | Cùng ID, tiếp tục 8 mục. Đổi quota áp dụng cho lần giao mới |
| Thẻ đến hạn bằng 0, không còn việc nào | “Không có việc bắt buộc”, không tạo thành tích giả |
| Chủ nhật tuần 1 và tuần 13 | Nghỉ và thi thử là hai trạng thái khác nhau |
| Dữ liệu cũ sai hoặc có vòng phụ thuộc | Chặn ghi, trả lỗi có thể xác định templateId |

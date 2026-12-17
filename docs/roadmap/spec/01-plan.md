# 01 · Bắt đầu và lịch 48 tuần

[Hợp đồng](00-contract.md) · W1 dữ liệu, W5 màn hình. R1.

## Đăng ký

Từ Hôm nay hoặc Cá nhân chọn “Xem lộ trình N4”. Hiện ngày bắt đầu, ngày thi kèm nhãn dự kiến, nhịp tuần, phạm vi học liệu thực tế, khoảng 60 phút ngày thường và 90 phút thứ 7. Cho xem thử tuần 1 trước khi lưu. Người học chọn bắt đầu từ bài 13, tự xác nhận phạm vi cũ hoặc kiểm tra đầu vào khi R2 sẵn sàng. Chỉ dùng mốc đã học để đề xuất. Không tạo hàng loạt thẻ, ghi đè learnedThroughLesson hay chấm đã nhớ.

- Bắt đầu mặc định 04/01/2027. Cho chọn thứ Hai khác, hiển thị ngày kết thúc dự kiến. Dịch các ngày tương đối theo tuần, giữ ngày thi riêng. Nếu lệch thì báo số ngày dư/thiếu, không tự nén. R1 chỉ kích hoạt khi tuần 48 kết thúc đúng ngày thi, hoặc chọn giữ lịch gốc và vào giữa kỳ. Các phương án khác cho xem thử. Đổi ngày thi chính thức cần bản lịch mới có xem trước và giữ lịch sử.
- Vào giữa kỳ cho chọn “Học từ đầu” với lịch phù hợp hoặc “Theo tuần hiện tại”. Trường hợp sau ghi các tuần trước là ngoài phạm vi, hỏi mốc kiến thức thực tế, không tạo nợ hồi tố hay đánh đạt. Trước ngày bắt đầu hiển thị đếm ngày và học tự do. Sau ngày thi xem tổng kết, không tạo thêm việc.
- Xác nhận tạo một enrollment. Quay lại không nhân đôi. Tạm dừng giữ tiến độ, không giao việc mới, FSRS vẫn chạy. Tiếp tục hiển thị khoảng nghỉ và [xem trước](05-recovery.md). Kết thúc cần xác nhận, giữ lịch sử. Lịch mới có ID riêng.
- Tuần 0 (R2) tự chọn trước khi bắt đầu. Chọn bài 1–12 đã học, tạo phiên ngắn tối đa 20 câu từ pool hiện có, chia đều các nhóm từ, ngữ pháp, nghe, đọc khi có. Báo số mẫu từng nhóm, phần thiếu ghi “Chưa đánh giá”. Chỉ kết quả học thật đi qua luồng ghi chuẩn. Đề xuất mục sai để củng cố, không dùng điểm để khóa bài 13.

## Nạp và đối chiếu dữ liệu

Đọc plan.json và các weeks/week-NN.json theo manifest, so all-weeks.json như bản đối chiếu. Kiểm schema tuần và quy tắc chéo, fail kèm đường dẫn, tuần, ngày, ID và lý do. Chặn đường dẫn ngoài thư mục weeks. Kiểm ngày lịch thật, thứ, 7 ngày liên tục mỗi tuần, phase, lesson, milestone, ID, tổng phút bắt buộc, checklist. Fixture gốc có 48 tuần, 336 ngày, 941 task, 822 bắt buộc, 119 tùy chọn, 19.695 phút bắt buộc. 40 ngày luyện đề có thêm 5 phút tùy chọn. Đây là số kiểm hồi quy cho revision này.

Bản runtime chỉ chứa metadata và mô tả tiếng Việt đã duyệt. Bỏ trường nhắc giờ ở mọi cấp. Không render HTML từ JSON. Không dùng chuỗi ví dụ tiếng Nhật, ngữ pháp hoặc suy từ title để tạo câu hỏi. Mapping biên tập theo templateId, lesson.number, reviewLesson, thứ và nguồn catalog. Bài 13 có 3 mục ngữ pháp trong lịch, 5 trong catalog. Hiển thị đầy đủ mục đã duyệt của app, ghi rõ nhóm trọng tâm nếu có mapping. Catalog N5 là giới hạn thực tế, không mở route 26–50 cho đến khi có nguồn hợp lệ.

| kind nguồn | Chế độ và điều kiện |
|---|---|
| anki | due theo [03](03-study.md), không yêu cầu Anki |
| vocab | Hai buổi từ mới tuần lesson dùng vocab. Củng cố giai đoạn practice dùng linked hoặc manual |
| kanji | Chọn chữ từ tập từ đã giao có dữ liệu nét. Viết ngoài app dùng manual |
| grammar, listening, reading, exercise | linked nếu có nội dung phù hợp, thiếu tín hiệu kết quả thì người học xác nhận |
| production, speaking, real-use, prepare, exam | manual. Giữ optional gốc. Thi thật chỉ xác nhận tham dự |
| review | Phân biệt ôn bài trước, tổng ôn, chữa đề theo ID. Không tạo thêm hàng đợi FSRS |
| selfcheck, plan | checklist 6 tiêu chí và quyết định xử lý điểm yếu |
| catch-up | Lối mở việc tồn, không tạo việc bắt buộc 0 phút |
| mock, analysis | R1 ghi nhận ngoài app, R2 dùng [07](07-exams.md) |

Thiếu nội dung có chủ đích như N4 hiển thị “Học ngoài app” kèm số bài, hướng dẫn và nút xác nhận. Nếu catalog đã hỗ trợ nhưng bị lỗi tải, hiển thị thử lại, không tự chuyển thành đã học.

**Nghiệm thu** — Hủy ở màn xác nhận không ghi DB. Vào tuần 14 không gọi loader N5 bài 26. Tuần 13 chủ nhật là thi thử. Sửa fixture trùng ID, sai tổng, thiếu tuần hoặc lệch bản gộp đều bị phát hiện. Ngày nghỉ không bị tính là bỏ học.

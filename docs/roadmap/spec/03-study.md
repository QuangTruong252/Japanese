# 03 · Ôn cách quãng và phiên học

[Hợp đồng](00-contract.md) · W3 lo chọn mục và điều hướng. W7 tích hợp các runner sau khi chốt transaction với W4.

## Ôn đến hạn

- Lấy mục có dueAt ≤ now, kể cả bài cũ ngoài bài đang học, chỉ giữ mục sinh được câu hỏi. Dùng thứ tự quá hạn lâu trước, hòa theo targetId. Mục không thể hỏi báo riêng, không xóa lịch. Không lấy mục mới tự lấp lô roadmap. Giữ nguyên hành vi /on-tap độc lập.
- Sức chứa = min(reviewBatchSize, floor(ngân sách giây / giây mỗi mục)). R1 ước tính 30 giây/mục, tối thiểu 1 khi có ngân sách dương. Lưu ID đủ điều kiện. Ví dụ 24 thẻ, batch 20, 15 phút → giao 20, hiện 4 còn lại. Không bắt học hết 15 phút nếu làm xong sớm. Hết giờ cho phép tiếp tục hoặc dời phần còn lại. Không tự đánh xong vì hết giờ.
- Nếu đã trả lời một mục sau thời điểm giao ở phiên khác trên thiết bị, đối soát bằng sự kiện học đã lưu có đúng targetId và thời điểm. Không suy từ dueAt mới hoặc sync đơn thuần. Khi không đủ bằng chứng và mục không còn đến hạn, đánh dấu miễn có lý do, tách khỏi số đã trả lời. Không hỏi lại chỉ để đủ số.
- Một mục trả lời sai vẫn được tính đã luyện, FSRS quyết định lịch học lại. Cùng mục quay lại trong ngày không mở lại nhiệm vụ đã xong. Cho “Ôn thêm” và hiển thị riêng số còn đến hạn. Không đưa writingCards vào reviewItems.

## Vào đúng phiên

| Việc | Điểm vào dự kiến | Bằng chứng |
|---|---|---|
| Ôn | /on-tap/phien?work=… | Kết quả phiên đã commit, lấy target thật gồm các cặp matching |
| Từ mới | /hoc/13/tu-vung?work=… | Từng lần tự chấm đã lưu qua saveVocabRecall |
| Ngữ pháp, hội thoại | /hoc/13 kèm tab hiện có | Tự xác nhận sau khi đọc nếu thiếu kết quả máy |
| Đọc, bài tập, viết | Runner hiện có khi chuyển được đúng phạm vi | Kết quả đã lưu tương ứng hoặc tự xác nhận có nhãn |
| Nói, viết giấy, bài ngoài app | Chi tiết công việc | Nút “Tôi đã làm”, có hoàn tác |

Xác thực work thuộc enrollment, đúng mode và đúng bài. Không tin targetIds từ URL. ID lạ, catalog thay đổi, link cũ sau khi dời hoặc đã xong → hiện giải thích và lối về ngày hiện tại. Không rơi vào phiên mặc định lẫn mục mới. Nếu có nháp tự do khác, cho tiếp tục nháp hoặc quay lại. Không ghi đè trước khi người dùng quyết định.

Từ mới dùng getVocabTargetId với **index gốc** trước khi lọc. Không tạo target mới bằng index trong lô. Với thẻ tự chấm, cho lật và chọn Học lại / Khó / Tốt / Dễ bằng cơ chế app hỗ trợ. Câu tự chấm máy giữ rateAnswer. Chỉ lib/fsrs.ts điều khiển lịch. Không thêm thẻ chiều ngược có lịch riêng trong v1.

## Ghi nhận và thoát

- Mã sự kiện ổn định theo phiên + lần trả lời. Kiểm trùng trước applyReview. Trong cùng transaction lưu reviewItems, pendingSync, lịch sử/phiên hiện có và evidence. Từ mới lưu theo thẻ. Ôn lưu khi chốt phiên theo practice-write.ts. Không chấm FSRS lần hai tại màn tổng kết.
- Nháp giữa phiên lưu vị trí, câu trả lời tạm và tập đích. Hiển thị “đang làm” khác với đã ghi kết quả. Tiếp tục sau reload không hỏi lại phần đã lưu. Nếu app gốc chưa có nháp loại đó, W7 bổ sung nháp local theo resumeKey. Quay lại Hôm nay sau commit, cho chọn việc kế hoặc nghỉ. Không tự chuyển khi chưa lưu xong.
- Một work hoàn thành khi mọi target duy nhất có bằng chứng còn hiệu lực hoặc được miễn có giải thích. Miễn toàn bộ hiển thị không cần ôn. Undo từ luồng gốc phải đảo evidence cùng transaction, từ chối nếu có kết quả mới hơn gây xung đột.

**Nghiệm thu** — Chỉ hỏi mục được giao, không lẫn từ mới. Kiểm 0/24/150 thẻ, matching, trả lời sai, undo, nhấn hai lần, reload khi dở, lỗi quota lưu trữ, nháp khác, phiên tự do, qua nửa đêm. Khi chưa đăng ký, chạy lại test cũ của review-queue, vocab-learning, practice-write và FSRS.

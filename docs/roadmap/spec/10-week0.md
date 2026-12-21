# 10 · Tuần 0: kiểm tra bài 1–12 và tổng ôn

R2, tách khỏi bộ xếp lịch 48 tuần. Quyết định cùng dev ngày 18/12/2026. Thay cho mục "Tuần 0" trong [01](01-plan.md).

## Mục tiêu

Trước khi vào bài 13, biết **cụ thể từ nào, mẫu ngữ pháp nào** của bài 1–12 cần ôn, rồi ôn chúng trong 7 ngày trước ngày bắt đầu. Đây không phải bài đo điểm. Kết quả không khóa bài 13 và không đổi lịch 48 tuần.

## Phần cốt lõi

Không có dữ liệu tần suất, nên **cốt lõi** = từ của bài 1–12 được dùng lại trong bài tập, nghe hoặc đọc của bài 13–25, cộng các câu giao tiếp (expression) có trong hội thoại bài 1–12. Danh sách được tính lúc build (`web/scripts/roadmap/build-week0-core.mjs` → `web/src/data/roadmap/week0-core.json`, 258 từ). `pnpm test` báo lỗi khi file này cũ. Từ ngoài cốt lõi sai không tính là lỗ hổng.

Chỉ phần cốt lõi quyết định kết luận. Ví dụ đúng 50/50 tổng thể nhưng cốt lõi 90%: kết luận "Phần cốt lõi đã chắc". Không gộp mọi nhóm thành một điểm.

## Bài kiểm tra (khoảng 25 phút, dừng giữa chừng được)

1. **Quét từ cốt lõi.** Mỗi từ chọn Biết / Không chắc / Không biết (phím 1–3, Backspace quay lại). Lưu sau mỗi lần chọn.
2. **Kiểm chứng.** Khoảng 20% số từ "Biết" (tối thiểu 10, tối đa 40), câu chọn nghĩa. Ước tính nhớ = số từ "Biết" × tỉ lệ đúng.
3. **Ngữ pháp.** 2 câu bài tập kiểu sách mỗi bài, tổng 24 câu, ưu tiên mẫu khác nhau. Câu sai trỏ thẳng tới mẫu qua targetId.
4. **Nghe và đọc kanji** (tham khảo). Mỗi cụm bài (1–3, 4–6, 7–9, 10–12) 1 câu nghe khi máy có giọng tiếng Nhật và 1 câu đọc kanji. Thiếu câu thì ghi "Chưa đánh giá".

Bước 2–4 là một phiên luyện chế độ kiểm tra: không hiện đúng/sai giữa chừng, có nháp, ghi lịch ôn qua luồng chuẩn. Từ chỉ tự nhận "Biết" mà không bị hỏi thì không ghi gì vào lịch ôn.

**Cần ôn** = từ "Không chắc", "Không biết", từ "Biết" bị kiểm chứng sai, và các mẫu ngữ pháp sai. **Phần cốt lõi đã chắc** khi ước tính nhớ ≥ 85% và sai ≤ 3 mẫu.

## Lịch Tuần 0

- 7 ngày ngay trước ngày bắt đầu lộ trình (chưa đăng ký thì theo ngày bắt đầu mặc định). Làm kiểm tra muộn giữa tuần thì tuần ngắn lại.
- Hàng đợi việc, không gắn ngày: phần hôm nay = phút còn lại chia đều số ngày còn lại. Bỏ ngày thì việc dồn sang sau. Danh sách hôm nay không co lại khi làm xong từng việc.
- Việc: ôn từ theo bài (chia đều, tối đa 10 từ mỗi việc), ngữ pháp của bài có mẫu sai, đọc kanji của bài có câu sai, nghe hiểu của cụm có câu sai, ngày cuối kiểm tra lại từ cần ôn.
- **Xong** lấy từ dữ liệu thật. Ôn từ xong khi mọi từ của việc được chấm lại sau lúc nộp bài. Việc luyện xong khi phiên mở cho nó đã lưu. Nghe hiểu do người học bấm "Đã xong".
- Đang có phiên luyện dở khác thì hỏi trước khi thay.

## Điểm vào

- `/lo-trinh/tuan-0`: giới thiệu → quét từ → bài kiểm tra → kết quả và lịch Tuần 0. Làm lại có xác nhận.
- Màn Bắt đầu lộ trình: dòng "Kiểm tra bài 1–12" (tùy chọn, hiện số từ cần ôn khi đã làm).
- Hôm nay trước ngày bắt đầu: dưới thẻ đếm ngày là lối vào bài kiểm tra, ngày Tuần 0 bắt đầu, hoặc việc Tuần 0 của hôm nay.
- Bản thử (`?scenario=`) không có Tuần 0 vì Tuần 0 đọc dữ liệu học thật.

## Lưu trữ

Trạng thái Tuần 0 (đánh giá khi quét, phiên kiểm tra, kết quả, việc) ở localStorage `jp:week0`, không nằm trong sao lưu. Mất thì làm lại bài kiểm tra. Mọi kết quả học thật đã nằm trong lịch ôn và được sao lưu như thường. Bản lưu hỏng hoặc khác phiên bản thì coi như chưa có.

## Để sau

Nhắc riêng cho Tuần 0, tổng kết Tuần 0, tự đổi thời lượng lộ trình theo kết quả, đọc hiểu đoạn văn trong bài kiểm tra.

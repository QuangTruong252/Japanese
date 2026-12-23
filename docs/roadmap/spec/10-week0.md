# 10 · Kiểm tra bài 1–14 đầu tuần 1 và ôn theo kết quả

R2, tách khỏi bộ xếp lịch 48 tuần. Quyết định cùng dev ngày 18/12/2026. Từ 21/12/2026 gộp vào tuần 1 của [01](01-plan.md); không còn tuần 0 riêng. Tên route `/lo-trinh/tuan-0` và khóa `jp:week0` giữ nguyên.

## Mục tiêu

Trước khi vào bài 15, biết **cụ thể từ nào, mẫu ngữ pháp nào** của bài 1–14 cần ôn, rồi ôn chúng trong tuần 1 (thứ Hai đến thứ Bảy từ ngày bắt đầu). Đây không phải bài đo điểm. Kết quả không khóa bài 15 và không đổi lịch 48 tuần.

## Phần cốt lõi

Không có dữ liệu tần suất, nên **cốt lõi** = từ của bài 1–14 được dùng lại trong bài tập, nghe hoặc đọc của bài 15–25, cộng các câu giao tiếp (expression) có trong hội thoại bài 1–14. Danh sách được tính lúc build (`web/scripts/roadmap/build-week0-core.mjs` → `web/src/data/roadmap/week0-core.json`, 268 từ). `pnpm test` báo lỗi khi file này cũ. Từ ngoài cốt lõi sai không tính là lỗ hổng.

Chỉ phần cốt lõi quyết định kết luận. Ví dụ đúng 50/50 tổng thể nhưng cốt lõi 90%: kết luận "Phần cốt lõi đã chắc". Không gộp mọi nhóm thành một điểm.

## Bài kiểm tra (khoảng 35 phút, dừng giữa chừng được)

1. **Quét từ cốt lõi.** Mỗi từ chọn Biết / Không chắc / Không biết (phím 1–3, Backspace quay lại). Lưu sau mỗi lần chọn.
2. **Kiểm chứng.** Khoảng 20% số từ "Biết" (tối thiểu 10, tối đa 40), câu chọn nghĩa. Ước tính nhớ = số từ "Biết" × tỉ lệ đúng.
3. **Ngữ pháp.** 2 câu bài tập kiểu sách mỗi bài, tổng 28 câu, ưu tiên mẫu khác nhau. Câu sai trỏ thẳng tới mẫu qua targetId.
4. **Nghe và đọc kanji** (tham khảo). Mỗi cụm bài (1–3, 4–6, 7–9, 10–12, 13–14) 1 câu nghe khi máy có giọng tiếng Nhật và 1 câu đọc kanji. Thiếu câu thì ghi "Chưa đánh giá".

Bước 2–4 là một phiên luyện chế độ kiểm tra: không hiện đúng/sai giữa chừng, có nháp, ghi lịch ôn qua luồng chuẩn. Từ chỉ tự nhận "Biết" mà không bị hỏi thì không ghi gì vào lịch ôn.

**Cần ôn** = từ "Không chắc", "Không biết", từ "Biết" bị kiểm chứng sai, và các mẫu ngữ pháp sai. **Phần cốt lõi đã chắc** khi ước tính nhớ ≥ 85% và sai ≤ 3 mẫu.

## Lịch ôn theo kết quả

- Thứ Hai đến thứ Bảy của tuần 1 (6 ngày, từ ngày bắt đầu lộ trình). Bài kiểm tra là việc bắt buộc của thứ Hai; làm trước thứ Hai thì coi là xong, thứ Hai chỉ nhắc nhẹ có thể làm lại. Làm kiểm tra muộn giữa tuần thì tuần ngắn lại.
- Hàng đợi việc, không gắn ngày và **không phải việc của Lộ trình**: không tạo việc chờ xếp, không tính vào tiến độ tuần. Phần hôm nay = phút còn lại chia đều số ngày còn lại, tối đa 45 phút mỗi ngày (phần dư không dồn vào ngày cuối mà về thẻ đến hạn). Bỏ ngày thì việc dồn sang sau nhưng vẫn theo trần. Danh sách hôm nay không co lại khi làm xong từng việc.
- Bộ nhớ chỉ có một nơi là lịch ôn (FSRS). Hàng đợi là lối vào có lọc vào chính các thẻ đó: ôn bằng `/on-tap` hay bằng việc trong hàng đợi đều tính, câu sai của bài kiểm tra vẫn ghi vào lịch ôn.
- Việc: ôn từ theo bài (chia đều, tối đa 10 từ mỗi việc), ngữ pháp của bài có mẫu sai, đọc kanji của bài có câu sai, nghe hiểu của cụm có câu sai, thứ Bảy kiểm tra lại từ cần ôn.
- **Xong** lấy từ dữ liệu thật. Ôn từ xong khi mọi từ của việc được chấm lại sau lúc nộp bài. Việc luyện xong khi phiên mở cho nó đã lưu. Nghe hiểu do người học bấm "Đã xong".
- Đang có phiên luyện dở khác thì hỏi trước khi thay.

## Điểm vào

- `/lo-trinh/tuan-0`: giới thiệu → quét từ → bài kiểm tra → kết quả và việc ôn theo kết quả. Làm lại có xác nhận.
- Màn Bắt đầu lộ trình: dòng "Kiểm tra bài 1–14" (làm được ngay hoặc vào sáng thứ Hai đầu tuần 1, hiện số từ cần ôn khi đã làm).
- Hôm nay trước ngày bắt đầu: dưới dòng đếm ngày là lối vào bài kiểm tra, hoặc "Đã kiểm tra" và ngày hàng đợi bắt đầu.
- Hôm nay trong tuần 1: dưới "Việc hôm nay" là hàng đợi "Ôn theo kết quả ngày x/6". Mục "Ôn thêm" cho thẻ đến hạn vượt lô vẫn hiện ở tuần 1.
- Bản thử (`?scenario=`) không có hàng đợi này vì nó đọc dữ liệu học thật.

## Lưu trữ

Trạng thái kiểm tra (đánh giá khi quét, phiên kiểm tra, kết quả, việc) ở localStorage `jp:week0`, không nằm trong sao lưu. Mất thì làm lại bài kiểm tra. Mọi kết quả học thật đã nằm trong lịch ôn và được sao lưu như thường. Bản lưu hỏng hoặc khác phiên bản thì coi như chưa có.

## Để sau

Nhắc riêng cho kiểm tra đầu tuần 1, tổng kết tuần ôn, tự đổi thời lượng lộ trình theo kết quả, đọc hiểu đoạn văn trong bài kiểm tra.

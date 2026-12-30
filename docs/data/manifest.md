# Manifest dữ liệu học N5 và N4

## 1. Nguồn và trạng thái

- `web/src/data/n5/` và `web/src/data/n4/` là nguồn duy nhất, sửa trực tiếp.
- Ngôn ngữ: `vi / en`.
- Câu luyện, nghe hiểu, nghe chép và bài đọc thêm từ 2026-12-28: người soạn, người duyệt và người giải không xem đáp án là ba bên khác nhau.
- Ngữ pháp 231 điểm: đối chiếu với tài liệu công khai trên mạng.
- Ngữ pháp N5 không có `guide.table`: 51 điểm chỉ có một dạng câu, hoặc bảng đã nằm ở điểm cùng nhóm trong bài.
- Ngữ pháp N5 không gắn dòng thoại: 6 điểm phân loại hoặc cách chia thể (`8:adjetivos`, `14:grupos-verbos`, `14:forma-te`, `17:forma-nai`, `18:forma-diccionario`, `19:forma-ta`) và 6 mẫu chưa xuất hiện trong hội thoại (`6:ka-tema`, `7:wa-nan-desu-ka`, `8:sou-desu-ne-8`, `12:yori`, `12:no-sustituto-12`, `23:ga-adjetivo`). Không thêm thoại chỉ để đủ mã.
- Từ vựng 2005 thẻ, chữ Hán 235 chữ và 10 bảng tra cứu: soát từng mục ngày 2026-12-29.
- Đối chiếu bản in giáo trình: `unverified` cho cả 50 bài.
- Người bản ngữ duyệt: chưa có.

---

## 2. Số lượng ngày 2026-12-29

| Nhóm | Vị trí trong mỗi cấp | N5 (bài 1–25) | N4 (bài 26–50) |
| :--- | :--- | ---: | ---: |
| Từ vựng, mỗi từ một ví dụ | `vocab/` | 991 | 1014 |
| Điểm ngữ pháp | `lessons/` | 141 | 90 |
| Ví dụ chính của ngữ pháp | `lessons/` | 424 | 271 |
| Chữ Hán | `kanji/` | 169 | 66 |
| Động từ | `verbs/verbs.json` | 156 | 278 |
| Câu luyện, gồm câu chốt | `drills.json` | 671 | 237 |
| Câu chốt bài riêng | `drills.json`, `use: "checkpoint"` | 50 | 50 |
| Nghe hiểu | `comprehension.json` | 247 | 200 |
| Nghe chép | `dictation.json` | 218 | 200 |
| Bài đọc / câu hỏi | `reading.json` | 52 / 156 | 25 / 75 |
| Câu dịch | `translation.json` | 1266 | 1134 |
| Bảng tra cứu | `reference/` | 10 | 0 |

---

## 3. Danh mục 10 bảng tra cứu nhanh (`reference/`)

1. `adjectives.json`: Cách chia tính từ đuôi い/な và 14 cặp tính từ trái nghĩa thông dụng.
2. `calendar.json`: Các tháng, ngày trong tháng, ngày trong tuần và mốc thời gian.
3. `counters.json`: Bảng hậu tố lượng từ đếm và tra cứu nhanh lượng từ.
4. `demonstratives.json`: Hệ thống từ chỉ thị こ・そ・あ・ど theo cự ly và chức năng.
5. `family.json`: Xưng hô gia đình mình (khiêm nhường) và gia đình người khác (tôn kính).
6. `greetings.json`: Các câu chào hỏi hàng ngày, xã giao lịch sự và trong lớp học.
7. `numbers.json`: Số đếm từ 0 đến hàng vạn, trăm triệu, số thập phân và phân số.
8. `particles.json`: Danh mục và chức năng ngữ pháp của toàn bộ trợ từ N5.
9. `question-words.json`: Toàn bộ các từ để hỏi N5 kèm ví dụ minh họa ngữ cảnh.
10. `time.json`: Cách đọc giờ, phút, thời lượng và cách đếm ngày, tuần, tháng, năm.

---

## 4. Ô trống có chủ đích trong `reference/`

- `adjectives.json`: `sections[0].tables[0].headers[0]`.
- `demonstratives.json`: `sections[0].tables[0].headers[0]`.

---

## 5. Checklist đối chiếu & kiểm chứng (Verification Checklist)

Đối chiếu là tùy chọn (app phục vụ cá nhân, dữ liệu hiện tại được dùng trực tiếp; sửa lỗi khi phát hiện). Khi có thời gian:

- [ ] **Từ vựng:** Đối chiếu 991 từ vựng với sách *Minna no Nihongo I - Bản dịch và Giải thích Ngữ pháp tiếng Việt* (Nhà xuất bản Trẻ).
- [ ] **Ngữ pháp:** Đối chiếu 141 điểm ngữ pháp và 424 câu ví dụ với các bài tương ứng (Bài 1–25).
- [ ] **Chữ Hán:** Đối chiếu 169 âm Hán-Việt với từ điển Hán-Việt chuẩn mực (Thiều Chửu / Đào Duy Anh) và kiểm tra 907 ví dụ ghép.
- [ ] **Động từ:** Xác nhận cách chia 5 thể của 156 động từ đối với các trường hợp đặc biệt (như 行きます, ある, 帰る...).
- [ ] **Bảng tra cứu:** Kiểm tra đối chiếu các bảng tổng hợp ở cuối sách giáo trình.

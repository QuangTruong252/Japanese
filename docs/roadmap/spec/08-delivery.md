# 08 · Kế hoạch giao việc cho Điều phối

[Danh mục](README.md) · Đọc [workflow hiện hành](../../workflow/README.md) và [quy ước code](../../engineering.md). Đây là kế hoạch cho đợt triển khai sau. Không cần khởi chạy tất cả worker cùng lúc.

## Sau G1

Hai [mockup Lộ trình](../../../design/lo-trinh/README.md) đã duyệt. Bước kế là Wave A. Điều phối chốt dữ liệu dùng chung, nguồn tranh và quyền ghi trước khi giao Wave B. W0 định nghĩa props cho mốc, trạng thái mở, tuần đích và bản nháp cấu hình. W5 sở hữu giao diện dùng chung của nhóm màn, tái sử dụng PaperKit và AppNav. W6, W8, W9 dùng cùng quy tắc chữ, khoảng cách, màu và trạng thái. Nếu cần component xuyên nhóm, giao một owner làm trước khi các worker khác import.

## Thứ tự và phụ thuộc

~~~
A   W0 hợp đồng + fixture + store giả + điểm mở rộng chung
                       ↓
B   W1 lịch   W2 lập ngày   W3 phiên   W4 Dexie   W5 UI   W6 dời   W8 tuần   W9 thi   Q link
                 ↓              ↓         ↓
C             W2+W3 test     W7 gắn runner          I ghép provider, route và các panel
                       ↓
D   Review độc lập và gửi link dev khi luồng chạy được → sửa → kiểm hồi quy → G2
~~~

Điều phối giới hạn theo số slot thực tế. Nếu chỉ có 3 worker, ưu tiên W3, W4, W1 trước, rồi W7, W2, W5, sau đó W6, W8, Q. W9 có thể lùi R2. Chỉ phụ thuộc contract khi chạy với store giả. Không phát hành R1 thiếu luồng thật. Q có thể làm sớm sau A để dev góp ý ngay lúc ghép luồng.

## Quyền ghi trong web/src/

Mỗi worker sở hữu cả test cùng tiền tố tại lib/*.test.ts. Đường dẫn dự kiến cần đối chiếu cây thư mục ngay trước khi viết brief. File chưa có thì chỉ chủ sở hữu tạo. Mọi file ngoài danh sách do Điều phối phân thêm trước khi sửa.

| Worker | Spec và đầu ra | Phạm vi ghi độc quyền |
|---|---|---|
| W0 · Nền | [00](00-contract.md), kiểu, API, fixtures, provider interface và test hợp đồng | lib/roadmap-contract.ts, lib/roadmap-fixtures.ts, lib/roadmap-fake.ts, components/roadmap/Provider.tsx |
| W1 · Nội dung | [01](01-plan.md), normalizePlan, adapter catalog và kiểm nguồn | lib/roadmap-plan*.ts, data/roadmap/, ../scripts/roadmap/ |
| W2 · Ngày | [02](02-daily.md), composeDay nhận selectDue qua dependency injection | lib/roadmap-daily*.ts |
| W3 · Phiên | [03](03-study.md), selectDue, resolveLaunch, đối soát target và giảm tập còn lại | lib/roadmap-study*.ts |
| W4 · Dữ liệu | [00](00-contract.md), RoadmapStore, helper transaction, backup, restore, reset | lib/roadmap-store*.ts, lib/db.ts, lib/backup.ts và test của backup |
| W5 · UI chính | [01](01-plan.md), [04](04-today.md), đăng ký, Hôm nay, bản đồ, mở chặng, cấu hình, lịch tuần và các điểm gắn panel | components/roadmap/main/ |
| W6 · Học bù | [05](05-recovery.md), previewMove, kiểm invariant và panel xác nhận | lib/roadmap-recovery*.ts, components/roadmap/recovery/ |
| W7 · Tích hợp học | [03](03-study.md), sau W3 và W4, nối runner, nháp và ghi nguyên tử | lib/roadmap-bridge*.ts, lib/practice-write.ts, lib/vocab-learning.ts và test tương ứng, các file runner/học từ Điều phối liệt kê cụ thể khi giao |
| W8 · Tiến độ | [06](06-progress.md), summarize, checklist, tổng kết | lib/roadmap-progress*.ts, components/roadmap/progress/ |
| W9 · Thi | [07](07-exams.md), form, lịch sử, lỗi sai | lib/roadmap-exams*.ts, components/roadmap/exams/ |
| Q · Link dev | [09](09-dev-qa.md), danh sách tình huống, bộ nạp dữ liệu giả cách ly | lib/roadmap-preview*.ts, components/roadmap/preview/ |
| I · Điều phối | Ghép các đầu ra, router, quyền truy cập preview, test xuyên luồng, cài đặt, cập nhật tài liệu sau duyệt | app/lo-trinh/, app/page.tsx, components/DashboardContent.tsx, app/ca-nhan/page.tsx, lib/roadmap-integration*.ts, components/roadmap/Root.tsx, các file cấu hình dùng chung |

**Điểm bàn giao bắt buộc** — W0 tạo kiểu đầy đủ cho Plan, Inputs, ChangeSet, Assessment, Progress, props của panel và hook, gồm lỗi và state rỗng. Cung cấp factory tạo fixture mới mỗi test và store giả có ghi, conflict, rollback. Thống nhất chữ ký helper W4 để W7 có thể chuẩn bị test. W0 tạo sẵn slot cho provider thật/giả và callback launch. W5 không import module chưa hoàn thành. I nối bằng props. W4 nhận kết quả kiểm hợp lệ thuần từ W6 qua adapter khi tích hợp. W3 không import W2. Không worker nào sửa barrel, DB, menu, script test chung ngoài owner.

Khi thiếu field, gửi ví dụ input, output, lý do và consumer bị ảnh hưởng cho Điều phối. W0 cập nhật một lần, tăng revision hợp đồng nếu phá tương thích, chạy test chung, thông báo các consumer trước khi tiếp tục. Không copy interface hay dùng any để né lỗi.

## Bộ fixture bắt buộc từ A

| ID | Dữ liệu | Kết quả quan sát được |
|---|---|---|
| start | Chưa tham gia, N5 qua bài 12 | Không tạo dữ liệu trước xác nhận |
| normal | 04/01, 24 due, 31 từ, quota 20 | 20 ôn + 15 từ + kanji, 4 ôn thêm |
| resume | Cùng ngày, ôn xong, 7/15 từ | CTA tiếp tục đúng 8 từ còn lại |
| empty | 0 due | Không buộc ôn |
| busy | 15 phút, 20 due | Giữ ôn, xem trước từ và kanji bị dời |
| late | 08/01, bỏ 05–07/01, 150 due | Một lô hiện tại, không gộp ba lô cũ |
| done | 07/01, còn real-use optional | Hoàn thành ngày |
| rest | 10/01 | Không ghi thiếu |
| week | 09/01, checklist 4 đạt, 2 cần ôn | Đánh giá xong, hai mục củng cố |
| external | 05/04, bài 26 chưa có nguồn | Xác nhận ngoài app |
| mock | 20–21/11 | Hai đề khác ID |
| error | Ghi thất bại giữa phiên | Dữ liệu trước còn nguyên, có retry |

## Kiểm và bàn giao

- Mỗi brief tại .work/<ngày-task>/ theo [common](../../workflow/briefs/common.md) và [implement](../../workflow/briefs/implement.md). Ghi spec, phạm vi, file cấm, chữ ký, fixture, lệnh test, tiêu chí và đường dẫn báo cáo. Phân Tier M cho logic lõi, L cho màn mới. Kiểm quota theo workflow khi thực sự giao.
- Worker chạy pnpm check và test liên quan trong web/, báo lỗi nền kèm file, không sửa chéo. Review độc lập theo ba lô dữ liệu, học/FSRS, UI và học bù. Kiểm cả file mới trong danh sách, không chỉ diff tracked. Chỉ Điều phối commit khi được phép theo quy trình.
- I kiểm lại trên store thật ở profile trống riêng. Đăng ký → học dở → reload → chấm → học bù → tự kiểm → backup → xóa → restore. Thử phiên tự do và dữ liệu có sẵn trước nâng cấp. Xác nhận không có ghi đúp ở pendingSync. Các kiểm thử ở store giả không chứng minh IndexedDB thật.
- Chạy pnpm check và pnpm test -- --test-reporter=dot khi chốt. Build khi thay đổi cấu hình, phụ thuộc hoặc build theo quy ước. Tắt dev server trước build. Kiểm chế độ preview bị vô hiệu trong production. Theo [UI QA toàn dự án](../../workflow/ui-qa.md), gửi dev các [link tình huống](09-dev-qa.md) đã kiểm ngay khi từng luồng chạy được, chỉ gửi lại phần đổi và kiểm hồi quy trước G2.
- Giữ R2 sau cờ riêng nếu chưa đạt, không để nút rỗng. Khi tắt roadmap, Home, lesson, review và tiến độ cũ vẫn dùng được. Không downgrade Dexie hoặc xóa dữ liệu để rollback UI.

## Mẫu giao nhanh

~~~
Task / tier / owner / wave
Đọc common.md + spec số … + contract revision …
Đầu vào và helper được import …
Được ghi … | Cấm sửa …
Fixture … → kết quả …
Ca lỗi và hồi quy phải kiểm …
Lệnh kiểm … | Phụ thuộc chưa sẵn sàng …
Trả report.md, URL theo tình huống nếu có UI, phần chưa kiểm và yêu cầu đổi contract.
~~~

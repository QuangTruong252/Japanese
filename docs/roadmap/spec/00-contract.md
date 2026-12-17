# 00 · Hợp đồng chung

[Danh mục](README.md) · Chủ sở hữu W0. Đóng băng v1 trước khi chia việc. Tên dưới đây là hợp đồng cần tạo trong web/src/lib/roadmap-contract.ts. Worker không tự thêm biến thể vào kiểu chung.

## Nguồn sự thật

1. Mẫu lịch chỉ đọc, có phiên bản nội dung riêng, dùng chung cho mọi lần tham gia. Bản phát hành chuẩn hóa tại build, không đọc filesystem từ browser. Không sửa [nguồn Claude](../jlpt-n4-2027-full/plan.json).
2. Dexie lưu lần tham gia, lịch ngày đã giao, bằng chứng hoàn thành và đánh giá. UI chỉ giữ trạng thái tạm. Ngày xem trước chưa tạo nhiệm vụ.
3. reviewItems và writingCards tiếp tục là hai lịch riêng. Chỉ luồng học thật được ghi lịch ôn. Không tính số lần mở trang, tick thủ công hoặc nhập điểm thi là kết quả FSRS.
4. Mã ngày YYYY-MM-DD tính theo timezone của lần tham gia. Timestamp UTC ISO cho sự kiện. Truyền now vào logic, không dùng toISOString cắt ngày địa phương. Khi focus lại hoặc qua nửa đêm, tính lại ngày trước khi tạo phiên. Phiên cũ hoàn tất muộn ghi cho việc gốc, ghi thời gian hoạt động ở ngày thực học. Không đổi ngày lịch sử khi đổi múi giờ thiết bị.

## Kiểu giao tiếp tối thiểu

~~~ts
type Day = string
type Mode = 'due' | 'vocab' | 'manual' | 'checklist' | 'mock' | 'linked'
type Status = 'pending' | 'active' | 'done' | 'deferred' | 'skipped' | 'blocked'
type Enrollment = {
  id: string, planId: string, revision: string, zone: string, start: Day,
  exam: Day, tentative: boolean, state: 'active' | 'paused' | 'ended',
  dailyWordCap: number, weekdayMinutes: number, saturdayMinutes: number,
  version: number
}
type Work = {
  id: string, originId: string, enrollmentId: string, templateId: string,
  day: Day, originalDay: Day, kind: string, title: string, mode: Mode,
  lesson: number | null, required: boolean, minutes: number, status: Status,
  targetIds: string[], completedIds: string[], exemptIds: string[], dependsOn: string[],
  reason?: string, successorIds: string[], version: number
}
type Daily = {
  enrollmentId: string, day: Day, version: number, budget: number,
  originalMinutes: number, workIds: string[], createdAt: string
}
type Evidence = {
  id: string, workId: string, at: string, source: 'recall' | 'session' |
  'manual' | 'assessment' | 'exemption' | 'undo', targetIds: string[],
  sessionId?: string, reverses?: string, activeMs?: number
}
type Snapshot = { daily: Daily, work: Work[], outstandingDue: number }
type Result<T> = { ok: true, value: T } |
  { ok: false, code: 'conflict' | 'invalid' | 'unavailable' | 'storage' }
~~~

- planId = jlpt-n4-2027-full. revision gắn bản nội dung bất biến và mapping học liệu, schemaVersion chỉ mô tả định dạng. ID lần tham gia ngẫu nhiên. ID việc gốc duy nhất theo enrollment + templateId, việc con theo originId + mã lần phân bổ + thứ tự. ID không phụ thuộc tiêu đề. Giữ thứ tự, ID gốc của tập từ và dấu kiểm tra phiên bản catalog để phát hiện đổi nội dung theo index.
- Hợp đồng bổ sung W0 phải xuất cùng fixture. Plan gồm metadata, tuần, ngày, task, checklist có mã ổn định, milestone. Inputs gồm enrollment, template ngày, ngày hiện tại, budget, mục đến hạn có thể hỏi, tập đã học, quota còn lại, catalog, việc chuyển đến. ChangeSet gồm expectedVersion, mã yêu cầu, danh sách trước/sau, phần chưa xếp và cảnh báo. Assessment gồm mã lần tham gia, tuần, loại, phiên bản và payload theo [06](06-progress.md), [07](07-exams.md). Launch gồm workId, mode, href, targetIds và resumeKey.
- API thuần đồng bộ: normalizePlan(raw, catalog) → Result<Plan>, composeDay(inputs) → Result<Snapshot>, selectDue(inputs) → string[], resolveLaunch(work, catalog) → Result<Launch>, previewMove(snapshot, calendar, budget) → Result<ChangeSet>, summarize(history, asOf) → Progress. Không import React, window hay Dexie trong các hàm này.
- RoadmapStore bất đồng bộ trả Promise<Result<T>>. enroll(config), load(day), ensureDay(inputs), record(evidence, expectedVersion), apply(changeSet), saveAssessment(assessment), setState(state, expectedVersion). load trả null nếu chưa lập ngày. Hook useRoadmap(day) trả loading/error/ready và actions. Giao diện dùng cùng hook với store giả qua provider. Mọi lệnh ghi mang enrollmentId, requestId và phiên bản mong đợi của bản ghi thay đổi. Lặp request giống nhau trả kết quả cũ trước khi xét conflict. Cùng ID khác payload trả invalid. Khi conflict, đọc lại, giữ nháp và yêu cầu xác nhận lại thay đổi lịch.

## Cấu hình cá nhân

RoadmapStore bổ sung updateSettings(enrollmentId, changes, expectedVersion, requestId) trả Promise<Result<Enrollment>>. Cập nhật các định mức và trạng thái tạm dừng hoặc tiếp tục trong cùng transaction khi bấm Lưu. Áp dụng cùng quy tắc chuyển trạng thái với setState. Mặc định tương ứng 15 từ, 60 phút ngày thường, 90 phút thứ Bảy. Đọc bản cũ thiếu định mức thời gian bằng giá trị mặc định. Không viết lại ngày đã giao. Trước đăng ký, các lựa chọn chỉ là nháp truyền vào enroll.

## Ghi và chuyển trạng thái

| Tác động | Kết quả |
|---|---|
| Bắt đầu việc đủ điều kiện | pending → active, tiếp tục dùng resumeKey cũ |
| Kết quả hợp lệ đã lưu | active → done khi đủ bằng chứng, nếu thiếu giữ active. Manual có thể pending → done |
| Hoàn tác | Chỉ đảo bằng chứng tương ứng, tính lại active/pending. FSRS chỉ đảo qua chức năng gốc nếu có hỗ trợ |
| Thiếu học liệu hoặc prerequisite | blocked có lý do và lối xử lý. Khi đủ điều kiện trở về pending hoặc active |
| Dời hoặc tách | Giữ phần đã làm, đánh deferred phần nguồn, tạo con cho phần còn lại. Không cộng hai lần |
| Bỏ qua có xác nhận | skipped kèm lý do, có thể mở lại. Luôn phân biệt với done |

Dexie thêm version tiếp theo tại lúc tích hợp (hiện thấy v10), upgrade không sửa version cũ. Stores dự kiến roadmapEnrollments (id, state), roadmapDays ([enrollmentId+day]), roadmapWork (id, [enrollmentId+day], originId), roadmapEvidence (id, workId), roadmapAssessments (id, [enrollmentId+week]), roadmapRequests (id). Duy nhất một active trong transaction. ensureDay đọc lại key và phiên bản trước khi tạo, hai tab nhận cùng một tập. Lỗi đầy bộ nhớ phải rollback, giữ phiên đang làm và cho thử lại.

Tất cả bảng roadmap là local-only trong v1, giống nhóm phiên đọc. Không thêm payload chưa hỗ trợ vào sync. Ghi cùng transaction với dữ liệu học và pendingSync hiện hành khi gắn bằng chứng phiên. Không gọi mạng trong transaction. Bao gồm bảng mới trong backup, restore và xóa dữ liệu. Backup cũ không có roadmap hợp lệ, cảnh báo trước khi thay thế dữ liệu hiện tại. Kiểm tra tham chiếu, phiên bản, ID trùng và vòng lặp việc con trước khi restore. Thiếu revision cũ thì cho đọc lịch sử, chặn tạo ngày sai và yêu cầu chuyển phiên bản có xem trước. Không tự gán target theo vị trí mới.

**Test hợp đồng** — Hai tab tạo ngày, ghi trùng, lỗi giữa transaction, hoàn tác, đổi ngày khi app ngủ, restore bản cũ/mới/hỏng, xóa dữ liệu và mất catalog. Kiểm tra lại phiên ôn thường và payload sync không đổi khi không đăng ký.

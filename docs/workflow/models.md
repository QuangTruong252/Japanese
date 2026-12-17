# Năng lực model & điều phối theo quota

Tài liệu riêng cho **Điều phối** (worker không cần đọc). Cập nhật file này khi đổi danh sách model hoặc gói quota.

## 1. Kiểm tra quota & điều phối linh hoạt

Trước khi thả worker (đặc biệt khi chạy nhiều worker song song hoặc task dài Tier M/L), Điều phối chạy:

```sh
node scripts/orca-quota.mjs
```

Lệnh đọc `result.rateLimits` từ `orca account list --json` và in tóm tắt 4 dòng (`claude`, `codex`, `antigravity/gemini`, `antigravity/3p`), không in email hay thông tin tài khoản cá nhân.

**Ngưỡng quyết định** (xét giá trị lớn hơn giữa cửa sổ 5h và 7 ngày):

- **`< 80%` (`OK`):** Dùng bình thường theo bảng vai trò; khi thả nhiều worker song song, ưu tiên rải sang nguồn còn dư nhiều.
- **`80% – 94%` (`GẦN HẾT`):** Chỉ giao task ngắn (Tier S hoặc 1 lượt kiểm nhanh); không thả song song nhiều worker; chuyển task dài Tier M/L sang nguồn dự phòng.
- **`≥ 95%` (`HẾT`):** Không giao thêm worker mới trên nguồn đó; chuyển ngay sang cột Dự phòng.

**Lưu ý tách bucket & xử lý khi hit limit giữa chừng:**

- Claude Code (`claude`) và Claude/GPT chạy qua Antigravity (`antigravity/3p`) là **2 hạn mức riêng**; khi `claude` chạm trần vẫn có thể dùng `antigravity/3p` hoặc chuyển sang `codex`.
- Nếu worker bị hit limit giữa chừng: **không retry lặp** trên cùng nguồn; kiểm tra phần đã làm (`git status` / `git diff` / `.work/`), chạy lại `node scripts/orca-quota.mjs`, rồi giao phần việc còn lại cho nguồn dự phòng còn quota.

## 2. Bảng năng lực model theo công cụ

### Antigravity

| Model | `--effort` mặc định | Năng lực nổi bật | Chi phí / Quota | Tránh dùng cho |
|---|---|---|---|---|
| `Orchestrator` (`Neon` + `Hydrogen`) | Planner `high` · Exec `medium` | Cân bằng tốt nhất giữa lập kế hoạch sâu (AA ~62) và thực thi rẻ | Trung bình | — |
| `Gemini 4 Neon` | `medium`–`high` | Suy luận & coding agent mạnh (AA ~61–62), nhanh và p/p hơn Carbon | Trung bình–Cao | Quét file đơn giản, tạo ảnh |
| `Gemini 4 Carbon` | `high` | Suy luận kỹ thuật dài hơi (AA ~60), chậm hơn Neon; giữ làm dự phòng | Cao | Công việc hàng ngày |
| `Gemini 4 Hydrogen` | `low`–`medium` | Rất nhanh, đọc ngữ cảnh lớn tốt (AA ~51–54, TB 4.1 ~57%), **p/p cao nhất** cho khảo sát/Tier S | **Rẻ** | Kiến trúc phức tạp, review logic lõi |

*(Có thể gọi `Claude Opus 5.5` / `Claude Sonnet 5.5` qua bucket `antigravity/3p` khi Claude Code hết quota.)*

### Claude Code

| Model | `--effort` mặc định | Năng lực nổi bật | Chi phí / Quota | Tránh dùng cho |
|---|---|---|---|---|
| `Claude Fable 5.2` | `high` | Đỉnh suy luận / Advisor (AA ~65) cho bài toán kiến trúc/bug cực hóc búa | **Rất đắt ($8/$40)** | Điều phối thường ngày, coding đại trà |
| `Claude Opus 5.5` | `medium`–`high` | Điều phối, phân tích yêu cầu mơ hồ, kiến trúc dài hơi (rẻ bằng nửa Fable 5.2) | Đắt ($4/$20) | Khảo sát đơn giản, sửa vặt |
| `Claude Sonnet 5.5` | `medium` | Coding & agentic mạnh nhất tầm giá (TB 4.0 ~70.6%), nội dung Việt/Nhật tự nhiên | Trung bình ($2/$10) | Quét chỉ đọc khối lượng lớn |
| `Claude Haiku 5.5` | `low`–`medium` | Cực nhanh, định tuyến, tóm tắt, quét source nhẹ | **Rất rẻ ($0.10/M)** | Logic phức tạp, review độc lập |

*(Bỏ qua các bản đời cũ trong menu: `Fable 5.1`, `Sonnet 5`, `Haiku 4.5`.)*

### Codex

| Model | `--effort` mặc định | Năng lực nổi bật | Chi phí / Quota | Tránh dùng cho |
|---|---|---|---|---|
| `GPT-6.2-Astra` | `high` | Frontier mạnh nhất phía OpenAI (AA ~62, dẫn đầu Agents' Last Exam) | **Rất đắt ($8/$40)** | Coding/review hàng ngày (dùng Sol) |
| `GPT-6.2-Sol` | `medium` (`high` khi review lõi) | Coding & multi-step cân bằng (AA ~57, AutomationBench ~71), bắt lỗi chặt | Trung bình | Tạo ảnh, quét sơ bộ |
| `GPT-6.1-Terra` | `medium` | Tối ưu **visual reasoning & Computer Use** (50.3%), ít bịa | **Rẻ ($1/$5)** | Kiến trúc, review logic sâu |
| `GPT-6-Luna` | `low` | **Tạo ảnh built-in** (giữ phong cách MaiPace), trích xuất đơn giản (AA ~38) | **Rất rẻ ($0.10/M)** | **Tuyệt đối không dùng** cho coding hay review |

## 3. Bảng chọn nhanh theo vai trò (kèm chuỗi dự phòng)

| Vai trò / Tác vụ | Mặc định | Chuỗi dự phòng theo quota |
|---|---|---|
| **Điều phối** (Bước 0, kiến trúc, viết brief) | Antigravity `Orchestrator` (`Neon high` + `Hydrogen med`) hoặc `Opus 5.5 (med–high)` | `GPT-6.2-Astra (high)` · Cố vấn cực khó: `Fable 5.2 (high)` |
| **Khảo sát codebase / Research chỉ đọc** (Bước 0) | `Gemini 4 Hydrogen (low–med)` | `Claude Haiku 5.5 (low–med)` |
| **Triển khai Tier S** (bug nhỏ, sửa UI/copy 1–3 file) | `Gemini 4 Hydrogen (med)` hoặc `Sonnet 5.5 (low–med)` | `GPT-6.2-Sol (low–med)` |
| **Triển khai Tier M/L** (tính năng, UI v3, nội dung N5) | `Claude Sonnet 5.5 (medium)` | 1) `GPT-6.2-Sol (medium)` → 2) `Gemini 4 Neon (medium)` (hoặc `Sonnet 5.5` qua `antigravity/3p`) |
| **Review độc lập** (Tier M/L — khác nhà cung cấp với Triển khai) | `GPT-6.2-Sol (med–high)` *(khi Claude triển khai)* | `Claude Sonnet 5.5` / `Opus 5.5 (med)` *(khi Codex triển khai)* hoặc `Gemini 4 Neon (high)` |
| **QA trình duyệt** (khi cần kiểm hồi quy hoặc tái hiện lỗi theo [UI QA](ui-qa.md)) | `GPT-6.1-Terra (medium)` | `Gemini 4 Hydrogen (medium)` |
| **Thiết kế** (mockup khi yêu cầu, illustration, icon) | `Codex GPT-6-Luna (low)` *(giữ phong cách hiện tại)* | — |

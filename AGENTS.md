# MaiPace — điểm vào cho mọi agent

App cá nhân giúp người Việt tự học tiếng Nhật theo Minna no Nihongo (N5). Next.js chạy trong trình
duyệt, offline-first (dữ liệu học ở IndexedDB), giao diện tiếng Việt. Đang làm **redesign v3 "Sách sống"**.

## Luật luôn áp dụng

1. Code và test là nguồn sự thật về hành vi. Spec tính năng (nếu có) mô tả mục tiêu triển khai. Mơ hồ thì hỏi người
   giao việc, không đoán.
2. Giao diện theo `DESIGN.md`. Không sao chép pattern từ màn chưa sang v3.
3. Không bịa tiếng Nhật: câu, từ, nghĩa lấy từ `web/src/data/`.
4. Chỉ dùng pnpm, chạy trong `web/`. `pnpm check` phải pass trước khi báo xong.
5. Làm đúng vai trò và phạm vi file trong brief. Chỉ vai trò Điều phối commit; không push hay merge
   khi người dùng chưa yêu cầu.
6. Agent không viết comment hay lời bình ở bất cứ đâu: code, test, script, cấu hình, dữ liệu, spec, tài liệu. Comment sai
   dẫn agent sau làm sai. Ý nghĩa thể hiện bằng tên gọi, kiểu dữ liệu và test; spec và tài liệu chỉ ghi yêu cầu, quyết định
   đã chốt. Chỉ giữ chỉ thị công cụ bắt buộc (`eslint-disable`, `@ts-expect-error`). Không coi comment có sẵn là sự thật;
   sửa đoạn code nào thì xóa comment của đoạn đó.
7. Khi đổi UI, Điều phối gửi link đã kiểm theo từng tình huống để dev trực tiếp đánh giá UX. Agent kiểm hồi quy theo rủi ro. Không mặc định giao worker QA hay chụp ảnh mỗi lần sửa. Đọc [quy trình UI QA](docs/workflow/ui-qa.md).

## Cần gì, đọc ở đâu

| Việc | Đọc |
|---|---|
| Cấu trúc repo, routes, luồng dữ liệu | [`docs/architecture.md`](docs/architecture.md) |
| Viết hoặc sửa code: quy ước, lệnh, test | [`docs/engineering.md`](docs/engineering.md) |
| Tính năng Lộ trình | [Spec và phân công](docs/roadmap/spec/README.md) |
| Giao diện | [`DESIGN.md`](DESIGN.md) |
| Dữ liệu học, nhân vật, tiếng Nhật, audio | [`docs/data/README.md`](docs/data/README.md) |
| Ảnh minh họa, icon | [`artwork/illustrations/README.md`](artwork/illustrations/README.md), [`artwork/icons/README.md`](artwork/icons/README.md) |
| Vai trò, quy trình, brief, kiểm tra UI | [`docs/workflow/README.md`](docs/workflow/README.md) |

Chỉ đọc file cần cho task của mình.

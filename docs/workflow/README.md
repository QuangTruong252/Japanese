# Quy trình làm việc nhiều agent

Vai trò gắn với **trách nhiệm**, không gắn với model hay công cụ. Bất kỳ agent nào (Claude, Gemini,
GPT…, qua CLI nào) cũng có thể nhận bất kỳ vai trò nào; Điều phối chọn theo năng lực và chi phí
của từng task và ghi lựa chọn vào brief.

## Vai trò

| Vai trò           | Làm gì                                                                                                                                                                                                    | Không làm                                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **Người dùng**    | Chốt hướng, duyệt wireframe/mockup (G1 khi có) và kết quả cuối (G2).                                                                                                                                      | —                                                                  |
| **Điều phối**     | Trao đổi với người dùng; khảo sát codebase (đẩy đọc nặng sang subagent) và **xác định trước thành phần/logic dùng chung**; chia pha & viết brief; chọn agent/model/effort; tự review/sửa nhanh cho task nhỏ; giao QA trình duyệt; commit; cập nhật `AGENTS.md`/`DESIGN.md`. | Đưa kết quả cho người dùng khi chưa có QA.                         |
| **Thiết kế**      | Mockup ảnh (chỉ khi bố cục mới hoặc người dùng/dev yêu cầu thêm vì wireframe chưa đủ rõ màu sắc); ảnh minh họa; icon. Cần khả năng tạo ảnh.                                                               | Sửa code app.                                                      |
| **Triển khai**    | Code đúng brief, chỉ trong các file được giao; chạy `pnpm check` và file test liên quan.                                                                                                                  | Chạy `pnpm dev`/`build`, commit, sửa ngoài phạm vi, `git stash`.   |
| **Review**        | Đọc `git diff -- <files>` đối chiếu brief và tài liệu đúng loại task; trả danh sách lỗi có mức độ.                                                                                                        | Sửa code, commit, đọc `report.md` trước khi review xong.           |
| **QA trình duyệt**| Chụp màn hình bằng `shoot.mjs`/`compare.mjs` theo 2 nhịp, kiểm `DESIGN.md` §12, trả danh sách điểm lệch.                                                                                                  | Sửa code app, chạy `pnpm build`, tự bật/tắt `pnpm dev`, commit.    |

Ràng buộc khi chọn agent:

- **Review độc lập** (agent hoặc model khác với Triển khai cùng task) chỉ bắt buộc ở **Tier M và Tier L** (xem phân tầng bên dưới).
- **Thiết kế** cần công cụ tạo ảnh; chỉ vẽ mockup ảnh khi bố cục mới hoặc khi người dùng/dev yêu cầu thêm để hình dung màu sắc/bố cục; mặc định dùng wireframe chữ (HTML chỉ khi người dùng yêu cầu).
- Chọn agent/model/effort theo bảng năng lực và kiểm tra quota trước khi giao worker tại [`docs/workflow/models.md`](models.md).

## Phân tầng quy trình (Tier S / M / L)

Chọn mức gọn nhất mà vẫn giữ an toàn để tránh cold-start và đọc lặp không cần thiết:

| Mức | Khi nào áp dụng | Quy trình rút gọn |
|---|---|---|
| **Tier S** (nhỏ) | Sửa bug rõ, chỉnh UI/copy nhỏ, 1–3 file; **không** đụng logic lõi (FSRS, Dexie, sync, parser, chấm điểm) và **không** thêm nội dung tiếng Nhật mới. | Bỏ Mockup/G1 và **bỏ worker Review độc lập** (Điều phối tự review diff). Vẫn bắt buộc `pnpm check`, test liên quan và QA trình duyệt nếu đổi UI trước G2. |
| **Tier M** (vừa) | Tính năng mới, diff lớn (> ~150–200 dòng), đụng logic lõi (FSRS/Dexie/sync/parser/chấm điểm), hoặc nội dung tiếng Nhật mới. | Khảo sát & tách phần dùng chung → (Pha 1 nền nếu có) → Triển khai → **Review độc lập** (gom theo lô/feature, không tách lẻ từng sub-task) → Sửa → QA chốt + full `pnpm test` 1 lần → G2 → Đóng. |
| **Tier L** (màn redesign v3) | Thiết kế lại hoặc dựng mới một màn. | Dùng lại pattern `PaperKit` đã có: chốt bằng **wireframe chữ** ở Bước 0; chỉ mở Bước 1 (Mockup ảnh + G1) khi bố cục mới hoàn toàn hoặc người dùng/dev yêu cầu thêm vì wireframe chưa đủ rõ màu sắc. Với UI đáng kể: chạy **QA trình duyệt nhịp 1** (`normal-light-390`) để bắt lệch thị giác sớm thay vì để Review đoán layout từ JSX. |

## Quy trình một task / màn

| Bước | Ai | Đầu ra |
|---|---|---|
| **0. Khảo sát & tách nền** | Điều phối (đẩy đọc code nặng sang subagent) | Hành vi, trạng thái, dữ liệu thật; **xác định trước các thành phần dùng chung và logic chung** (component, helper, type, schema, store) cần làm trước để tránh worker viết trùng; wireframe chữ nếu là màn mới/redesign. |
| **1. Mockup** *(chỉ khi bố cục mới hoặc người dùng/dev yêu cầu)* | Thiết kế | Ảnh 390 px (sáng; tối khi cần) theo `briefs/mockup.md`. |
| **G1** *(khi có Bước 1)* | Người dùng | Duyệt (có thể nhiều vòng). Bản duyệt lưu `design/<màn>/mockup-vN.png`. |
| **2. Triển khai** | Triển khai | Code theo `briefs/implement.md`. Nếu có phần dùng chung từ Bước 0 thì chạy **2 pha (Wave)**: Pha 1 làm xong phần dùng chung trước; Pha 2 mới thả song song các worker tiêu thụ (mỗi worker sửa tập file tách rời và import lại phần Pha 1). |
| **3. Review & QA nhịp 1** | Review / QA trình duyệt / Điều phối | Tier M/L: Review độc lập (`briefs/review.md`, gom theo lô) trên `git diff -- <files>`; Tier S: Điều phối tự review diff. Task có UI chạy QA nhịp 1 (`briefs/qa.md`, chụp `normal-light-390`). |
| **4. Sửa** | Điều phối hoặc Triển khai | Lỗi Chặn/Nên sửa nhỏ (< ~30 dòng, không đổi thiết kế) → **Điều phối sửa thẳng** để tránh spawn lại worker cold-start; lỗi lớn hơn mới giữ/giao lại Triển khai. |
| **5. QA chốt** | QA trình duyệt + Điều phối | Điều phối chạy `pnpm check` và full `pnpm test -- --test-reporter=dot` **đúng 1 lần**; **chỉ chạy `pnpm build` khi đổi cấu hình, build hoặc phụ thuộc** (tắt `pnpm dev` trước khi build). QA trình duyệt chạy nhịp 2 (đủ theme/độ rộng/trạng thái) trước G2. |
| **G2** | Người dùng | Review kết quả. |
| **6. Đóng** | Điều phối | Commit; cập nhật "Trạng thái màn" trong `DESIGN.md`; xóa code legacy không còn ai dùng. |

## Song song hóa nhiều worker

Mặc định chạy **cùng checkout (`--worktree current`)** để nhẹ đĩa, không tốn setup `.next` và tránh tốn công merge/dọn trùng lặp khi ghép nhánh. Tuân thủ 3 luật cứng:

1. **Phạm vi file ghi không giao nhau:** Không giao cùng 1 file cho 2 worker chạy song song.
2. **Có phần dùng chung → chạy 2 pha (Wave):** Thành phần/logic chung do Điều phối xác định ở Bước 0 phải làm xong ở Pha 1 rồi mới chạy song song Pha 2; brief Pha 2 ghi rõ đường dẫn và chữ ký hàm/component để `import` lại.
3. **Cách ly kiểm tra:** Worker Triển khai chỉ chạy file test liên quan (`node --test --test-reporter=dot <file>`); worker Review chỉ đọc `git diff -- <danh-sách-file-của-task>`, không chạy `git diff` trần.

Chỉ tách worktree riêng khi bất đắc dĩ phải chạy song song 2 luồng lớn đụng sâu vào cấu trúc, cấu hình hoặc build dùng chung.

## Brief và trao đổi

- Mẫu: `briefs/common.md` (luật dùng chung), `briefs/implement.md`, `briefs/review.md`, `briefs/qa.md`, `briefs/mockup.md`, `briefs/asset.md`.
- Mỗi task một thư mục làm việc `.work/<YYYYMMDD-slug>/` (git bỏ qua): `brief.md`, `report.md`, `review.md`, `qa.md`, ảnh nháp. Chỉ thứ đã duyệt mới vào repo (`design/`, code, asset).
- Brief phải tự đủ vì worker không thấy lịch sử chat, nhưng **chỉ trỏ tài liệu đúng loại task** (không ép đọc toàn bộ `DESIGN.md` hay `docs/data/README.md` cho task thuần logic). Mọi brief đều trỏ `docs/workflow/briefs/common.md` để không lặp lại luật chung.
- **Định dạng đầu ra gọn (delta-only):**
  - `report.md` ≤ ~20 dòng: file đã đổi, quyết định/đánh đổi, chỗ lệch brief và lý do, kết quả lệnh 1 dòng, mục "Cần xem trên trình duyệt" (nếu đổi UI). Không kể lại `git diff`.
  - `review.md` và `qa.md`: chỉ ghi lỗi/điểm lệch có hành động; không có lỗi thì ghi đúng 1 dòng `OK — không có lỗi` / `OK — không có điểm lệch`.

## Git

- Làm trên nhánh feature. Chỉ Điều phối commit, mỗi task một commit (message nói vì sao), sau khi QA.
- Không push, merge hay force khi người dùng chưa yêu cầu. Không commit `.work/`, `.ui-qa/`.

## Kiểm tra UI

Dev server do người dùng hoặc Điều phối chạy (`pnpm dev`, cổng 3000); agent khác không bật/tắt nó. Chụp theo **2 nhịp** để không nạp thừa ảnh nặng vào context:

```sh
# Nhịp 1 (bắt lệch nhanh): 1 trạng thái × 1 theme × 390 px, ghép cạnh mockup nếu có
node scripts/ui-qa/shoot.mjs --route <route> --states normal --themes light --widths 390
node scripts/ui-qa/compare.mjs design/<màn>/mockup-vN.png .ui-qa/<màn>/normal-light-390.png

# Nhịp 2 (chốt trước G2 sau khi hết lệch nhịp 1): đủ tổ hợp cần kiểm
node scripts/ui-qa/shoot.mjs --states normal,many --themes light,dark --widths 390,1280      # Bảng tin
node scripts/ui-qa/shoot.mjs --route hoc/tra-cuu --states normal                            # route khác: không có "/" đầu
```

- Trạng thái dữ liệu (`scripts/ui-qa/seed.js`): `new`, `normal`, `many`, `done`. Seed ghi vào profile trình duyệt của công cụ chụp, không đụng dữ liệu thật của người dùng.
- So từng phần với mockup (nếu có): nhãn, icon, viền, hình ô, ảnh, đậm/nghiêng chữ, khoảng cách. Mỗi điểm lệch phải được sửa hoặc ghi lý do giữ trước khi đưa người dùng (G2).
- Checklist đầy đủ: `DESIGN.md` §12.

## Ghi chú vận hành

Ghi chú theo công cụ, không phải luật vai trò.

- **Điều phối nhiều agent:** Orca (`orca skills get orchestration` để xem hướng dẫn đúng phiên bản).
  Worker chạy trong cùng checkout; brief truyền qua `.work/`. Một vòng điển hình:
  `orca orchestration run-create` → `worker-start --spec "<đọc .work/<id>/brief.md>" --worktree current --agent <cli> --model <id> --effort <mức>` → `node scripts/orca-wait.mjs` (bỏ qua heartbeat) → tự nghiệm thu → `check --ack <deliveryId>` → `worker-release --dispatch <id>`.
  Luôn ghi rõ `--model` và `--effort` (không ghi thì có CLI chạy mức suy luận cao nhất, tốn hạn mức).
  Terminal worker mà người dùng đã thao tác sẽ được giữ lại (`user_takeover`); để người dùng tự đóng.
- **Chọn model, `--effort` & kiểm tra quota:**
  - Xem bảng năng lực model, mức `--effort`, chuỗi dự phòng theo vai trò và ngưỡng chuyển tải tại [`docs/workflow/models.md`](models.md).
  - Chạy `node scripts/orca-quota.mjs` trước khi thả worker để tránh giao việc cho nguồn đang chạm hạn mức (`≥ 80%` hạn chế, `≥ 95%` chuyển sang nguồn dự phòng).
  - Hạn chế nạp hàng loạt ảnh mockup/QA vào phiên Điều phối; giao ảnh nặng cho agent Thiết kế / QA trình duyệt xử lý rồi trả danh sách điểm lệch dạng chữ.
- **Nghiệm thu:** không tin báo cáo của worker; tự chạy lại lệnh nghiệm thu (`pnpm check`, `pnpm test -- --test-reporter=dot`) và đọc diff. Refactor chỉ đổi comment kiểm được bằng máy: so kết quả `transpileModule` (bỏ comment) của HEAD và bản mới.
- **CLI chạy không tương tác:** đóng stdin (`< /dev/null`), nếu không một số CLI (vd. `codex exec`) sẽ treo chờ input. Chỉ dùng chế độ bỏ qua sandbox/approval khi người dùng đã cho phép.
- **Tạo ảnh:** đính kèm ảnh tham chiếu bằng đường dẫn file. Worker chỉ tạo ảnh, **không tự ghi file ảnh** (Codex chép ảnh bằng base64 qua shell rất chậm và tốn hạn mức); Điều phối lấy ảnh từ `~/.codex/generated_images/<thread>/` theo thứ tự thời gian rồi chép vào `.work/`.
- **Trình duyệt:** `agent-browser`. Trang cuộn trong `#app-scroll-container`, nên để chụp hết trang hãy đặt viewport cao bằng nội dung thay vì `--full` (`shoot.mjs` đã làm). Gỡ lớp phủ dev của Next (`nextjs-portal`) trước khi chụp.
- **Next:** không chạy `pnpm build` khi `pnpm dev` đang chạy trong cùng `web/` (dùng chung `.next`).
- **Windows:** tên file Unicode trong git cần `git -c core.quotepath=false`; đường dẫn có `[so]` phải đặt trong ngoặc kép.

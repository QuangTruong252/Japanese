# Quy trình làm việc nhiều agent

Vai trò gắn với **trách nhiệm**, không gắn với model hay công cụ. Bất kỳ agent nào (Claude, Gemini,
GPT…, qua CLI nào) cũng có thể nhận bất kỳ vai trò nào; Điều phối chọn theo năng lực và chi phí
của từng task và ghi lựa chọn vào brief.

## Vai trò

| Vai trò           | Làm gì                                                                                                                                                                                                    | Không làm                                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **Người dùng (dev)** | Chốt hướng, duyệt G1 khi có, trực tiếp thử UI/UX qua link và duyệt kết quả cuối (G2). | Không phải tự dựng dữ liệu QA hay chụp ảnh. |
| **Điều phối** | Trao đổi, khảo sát (giao subagent khi cần đọc nhiều), tách phần dùng chung, chia pha, chọn agent/model/effort, viết brief, ghép luồng, kiểm và gửi link, theo dõi feedback, kiểm hồi quy hoặc giao QA, commit và cập nhật tài liệu. | Tự duyệt thay dev hoặc coi im lặng là G2. |
| **Thiết kế**      | Mockup ảnh (chỉ khi bố cục mới hoặc người dùng/dev yêu cầu thêm vì wireframe chưa đủ rõ màu sắc); ảnh minh họa; icon. Cần khả năng tạo ảnh.                                                               | Sửa code app.                                                      |
| **Triển khai**    | Code đúng brief, chỉ trong các file được giao; chạy `pnpm check` và file test liên quan.                                                                                                                  | Chạy `pnpm dev`/`build`, commit, sửa ngoài phạm vi, `git stash`.   |
| **Review**        | Đọc `git diff -- <files>` đối chiếu brief và tài liệu đúng loại task; trả danh sách lỗi có mức độ.                                                                                                        | Sửa code, commit, đọc `report.md` trước khi review xong.           |
| **QA trình duyệt** (khi cần) | Kiểm kỹ thuật theo rủi ro, tái hiện lỗi và xác minh link theo [brief QA](briefs/qa.md). | Sửa code app, chạy build, bật/tắt dev server, commit, duyệt UX. |

Ràng buộc khi chọn agent:

- **Review độc lập** (agent hoặc model khác với Triển khai cùng task) chỉ bắt buộc ở **Tier M và Tier L** (xem phân tầng bên dưới).
- **Thiết kế** cần công cụ tạo ảnh; chỉ vẽ mockup ảnh khi bố cục mới hoặc khi người dùng/dev yêu cầu thêm để hình dung màu sắc/bố cục; mặc định dùng wireframe chữ (HTML chỉ khi người dùng yêu cầu).
- Chọn agent/model/effort theo bảng năng lực và kiểm tra quota trước khi giao worker tại [`docs/workflow/models.md`](models.md).

## Phân tầng quy trình (Tier S / M / L)

Chọn mức gọn nhất mà vẫn giữ an toàn để tránh cold-start và đọc lặp không cần thiết:

| Mức | Khi nào áp dụng | Quy trình rút gọn |
|---|---|---|
| **Tier S** (nhỏ) | Sửa bug rõ, chỉnh UI/copy nhỏ, 1–3 file; **không** đụng logic lõi (FSRS, Dexie, sync, parser, chấm điểm) và **không** thêm nội dung tiếng Nhật mới. | Bỏ Mockup/G1 và **bỏ worker Review độc lập** (Điều phối tự review diff). Vẫn bắt buộc `pnpm check`, test liên quan và kiểm đúng tình huống bị ảnh hưởng nếu đổi UI. Gửi dev link trực tiếp trước G2. |
| **Tier M** (vừa) | Tính năng mới, diff lớn (> ~150–200 dòng), đụng logic lõi (FSRS/Dexie/sync/parser/chấm điểm), hoặc nội dung tiếng Nhật mới. | Khảo sát & tách phần dùng chung → (Pha 1 nền nếu có) → Triển khai → **Review độc lập** (gom theo lô/feature, không tách lẻ từng sub-task) → Nếu có UI, gửi link khi ghép được luồng → Sửa → Kiểm hồi quy theo rủi ro + full `pnpm test` 1 lần → G2 → Đóng. |
| **Tier L** (màn redesign v3) | Thiết kế lại hoặc dựng mới một màn. | Dùng lại pattern `PaperKit` đã có: chốt bằng **wireframe chữ** ở Bước 0; chỉ mở Bước 1 (Mockup ảnh + G1) khi bố cục mới hoàn toàn hoặc người dùng/dev yêu cầu thêm vì wireframe chưa đủ rõ màu sắc. Review độc lập. Gửi link sớm khi có luồng chạy được, kiểm đầy đủ §12 khi bố cục ổn định trước G2.

## Quy trình một task / màn

| Bước | Ai | Đầu ra |
|---|---|---|
| **0. Khảo sát & tách nền** | Điều phối (đẩy đọc code nặng sang subagent) | Hành vi, trạng thái, dữ liệu thật; **xác định trước các thành phần dùng chung và logic chung** (component, helper, type, schema, store) cần làm trước để tránh worker viết trùng; wireframe chữ nếu là màn mới/redesign. |
| **1. Mockup** *(chỉ khi bố cục mới hoặc người dùng/dev yêu cầu)* | Thiết kế | Ảnh 390 px (sáng; tối khi cần) theo `briefs/mockup.md`. |
| **G1** *(khi có Bước 1)* | Người dùng | Duyệt (có thể nhiều vòng). Bản duyệt lưu `design/<màn>/mockup-vN.png`. |
| **2. Triển khai** | Triển khai | Code theo `briefs/implement.md`. Nếu có phần dùng chung từ Bước 0 thì chạy **2 pha (Wave)**: Pha 1 làm xong phần dùng chung trước; Pha 2 mới thả song song các worker tiêu thụ (mỗi worker sửa tập file tách rời và import lại phần Pha 1). |
| **3. Review và bàn giao luồng** | Điều phối / Review | Tier M/L review độc lập theo lô theo [brief](briefs/review.md), Tier S Điều phối tự review. Khi có UI chạy được, Điều phối kiểm đường dẫn rồi gửi dev [link theo tình huống](ui-qa.md). Có thể lấy phản hồi song song với review. |
| **4. Sửa và kiểm lại** | Điều phối / Triển khai | Điều phối sửa trực tiếp lỗi nhỏ dưới khoảng 30 dòng nếu không đổi thiết kế, giao lại worker với thay đổi lớn. Chỉ gửi lại link bị ảnh hưởng. Khi chờ dev, tiếp tục task độc lập. |
| **5. Kiểm trước G2** | Điều phối | Dọn code legacy không còn dùng trong phạm vi lô trước khi kiểm. Chạy `pnpm check` và full `pnpm test -- --test-reporter=dot` một lần khi chốt lô. Chỉ chạy `pnpm build` khi đổi cấu hình, build hoặc phụ thuộc, tắt dev server trước. Nếu đổi UI, kiểm hồi quy theo [mức rủi ro](ui-qa.md), có thể giao worker QA. Báo rõ phần chưa kiểm. |
| **G2** | Người dùng | Duyệt kết quả cuối. Phản hồi sớm trên một link chỉ áp dụng cho tình huống đó. Nếu cần sửa, quay lại bước 4. |
| **6. Đóng** | Điều phối | Cập nhật §11 của `DESIGN.md` khi trạng thái màn thay đổi. Commit theo phạm vi được giao. |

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
  - `report.md` ≤ ~20 dòng: file đã đổi, quyết định/đánh đổi, chỗ lệch brief và lý do, kết quả lệnh 1 dòng, route, trạng thái, thao tác và kỳ vọng nếu đổi UI. Không kể lại `git diff`.
  - `review.md` chỉ ghi lỗi có hành động, nếu sạch ghi `OK — không có lỗi`. Khi có QA riêng, `qa.md` ghi link đã thử, phạm vi, kết quả và phần chưa kiểm. Điều phối theo dõi góp ý trong `dev-feedback.md` khi có nhiều vòng.

## Git

- Làm trên nhánh feature. Chỉ Điều phối commit, mỗi task một commit (message nói vì sao), sau khi QA.
- Không push, merge hay force khi người dùng chưa yêu cầu. Không commit `.work/`, `.ui-qa/`.

## Kiểm tra UI

Áp dụng [Quy trình UI QA toàn dự án](ui-qa.md) cho mọi thay đổi giao diện. Dev đánh giá trải nghiệm trực tiếp qua link. Điều phối chịu trách nhiệm xác minh link, xử lý phản hồi và kiểm hồi quy kỹ thuật. Không mặc định chụp ảnh hoặc mở worker QA cho từng task.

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

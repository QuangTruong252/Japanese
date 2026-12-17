# UI QA toàn dự án

Áp dụng cho mọi màn MaiPace, kể cả chỉnh nhỏ trên màn cũ. [Workflow](README.md) quy định vai trò, review và G2. [DESIGN §12](../../DESIGN.md) là checklist kỹ thuật. Dev trực tiếp đánh giá UI/UX qua link. Điều phối chịu trách nhiệm chuẩn bị tình huống, kiểm kỹ thuật và theo dõi đến khi chốt.

## 1. Gửi sớm khi có luồng chạy được

1. **Triển khai** ghi trong report route cụ thể, tham số hoặc tab, trạng thái đầu vào, thao tác, kết quả mong đợi và phần chưa kiểm. Gom theo hành trình người dùng, kể cả khi nhiều worker cùng làm một luồng.
2. **Điều phối** dùng server có sẵn hoặc chạy `pnpm dev` trong `web/` khi cần. Chỉ dev hoặc Điều phối quản lý server. Mở từng link trên bản tích hợp, thử thao tác chính và xác minh đúng trạng thái. HTTP 200 chưa chứng minh mở đúng màn. Nếu lỗi, sửa đường dẫn hoặc dữ liệu trước khi gửi. Không chờ ảnh, full suite hay tất cả worker xong mới lấy phản hồi.
3. **Dev** nhận ngay trong chat các link bấm được kèm điều cần nhìn. Ưu tiên 1–5 tình huống mỗi vòng, link trước, mô tả ngắn. Giữ link khả dụng trong thời gian đã báo. Nếu đổi cổng, tắt server để build hay cần dọn worktree, báo rõ và cập nhật link khi mở lại. Không tắt server do dev quản lý nếu chưa được phép.
4. **Điều phối** chuyển góp ý thành việc cụ thể, giữ mã tình huống qua các vòng. Khi có nhiều vòng, ghi vào `.work/<task-id>/dev-feedback.md` gồm mã, bản chạy, link, nhận xét, mức độ, người xử lý, kết quả và trạng thái. Chỉ gửi lại tình huống bị ảnh hưởng cùng thay đổi cần xem. Tiếp tục review, test và task độc lập trong lúc chờ.
5. **Trước G2**, kiểm hồi quy trên bản đã ghép theo bảng dưới. Nếu còn lỗi chặn, sửa và kiểm lại. Nêu rõ môi trường đã thử, phần chưa kiểm và các điểm lệch có chủ đích. Chờ dev duyệt kết quả cuối, không tự suy ra G2 từ việc dev chưa phản hồi.

## 2. Chuẩn bị link dùng được

- Ưu tiên URL của app hiện có đến đúng bài, tab, bộ lọc hoặc bước. Dùng origin thực tế. Nếu không thể liên kết sâu, đưa link gần nhất đã kiểm cùng các bước ngắn để tới trạng thái. Không bịa query, không gửi link mẫu như bản chạy.
- Với trạng thái phụ thuộc IndexedDB, ưu tiên preview hoặc fixture cách ly có thể đặt lại. Ghi rõ dùng dữ liệu thử hay thật, có ghi dữ liệu không, giới hạn của preview. Chỉ seed trên profile QA riêng. Dữ liệu trên máy agent không đi theo URL sang máy dev. Không yêu cầu dev tự sửa DB, không đặt token, thông tin cá nhân hoặc dữ liệu học trong URL.
- Nếu chưa có preview, không bắt buộc xây một hệ thống preview cho thay đổi nhỏ. Với trạng thái khó tái hiện hoặc có thể mất dữ liệu, agent kiểm trong môi trường riêng, gửi bằng chứng phù hợp và ghi rõ giới hạn. Không dẫn dev vào thao tác phá hủy trên dữ liệu thật.
- Trên iPhone hay máy khác, dùng địa chỉ LAN trong mạng tin cậy hoặc preview được phép. `localhost` chỉ dùng trên máy chạy app. Không tự công khai server. Nếu chỉ xác minh trên máy dev, nói rõ phạm vi đó, không tuyên bố đã thử trên điện thoại.

### Mẫu tin nhắn bàn giao

> **<Luồng> · vòng <n> · <revision hoặc bản làm việc và giờ> · <môi trường>**
>
> <Dữ liệu thử/thật, khả năng reset, thời gian truy cập, giới hạn>
>
> 1. <Link bấm được đến trạng thái đã kiểm> — <Thao tác>. <Kỳ vọng hoặc điều muốn dev đánh giá>?
>
> 2. <Link bấm được đến trạng thái đã kiểm> — <Thao tác>. <Điều cần xem>?
>
> Phản hồi theo số thứ tự, ví dụ “2 · iPhone · nút Tiếp tục bị che”.

Thay toàn bộ chỗ giữ chỗ trước khi gửi. Không yêu cầu dev lập báo cáo hay cung cấp ảnh nếu mô tả đã đủ.

## 3. Kiểm hồi quy theo rủi ro

Chọn theo phạm vi ảnh hưởng thực tế. Tier M/L vẫn cần review độc lập. Điều phối tự kiểm hoặc giao [QA trình duyệt](briefs/qa.md) khi cần, nhất là với luồng phức tạp, lỗi thiết bị, thay đổi dùng chung hoặc khi dev yêu cầu.

| Thay đổi | Agent kiểm trên bản tích hợp |
|---|---|
| Thuần logic, không ảnh hưởng hiển thị hay tương tác | Test và review theo tier, bỏ bàn giao UI |
| Copy, spacing, màu hoặc trạng thái cục bộ | Mở đúng trường hợp, kiểm thao tác, chữ dài, tràn và theme bị ảnh hưởng |
| Form, phiên học, luồng nhiều bước | Đi xuyên luồng, quay lại, reload, lưu và phục hồi, lỗi, focus, mobile hẹp và desktop, sáng/tối ở phần đổi. Xác minh dữ liệu thật trên profile thử nếu có ghi |
| Màn mới, redesign, navigation, sticky, token hoặc component dùng chung ảnh hưởng nhiều màn | Khi bố cục ổn định, kiểm đầy đủ DESIGN §12 trên các màn và trạng thái chịu ảnh hưởng. Với lỗi đặc thù thiết bị, kiểm trên thiết bị tương ứng khi có và báo rõ khoảng trống |

Sau khi sửa, kiểm lại lỗi và các phần có nguy cơ hồi quy. Nếu phạm vi lan rộng, tăng mức kiểm tương ứng. Không lặp toàn bộ ma trận sau mỗi chỉnh sửa cục bộ. Test tĩnh và preview giả không thay thế kiểm tương tác hoặc lưu dữ liệu thật.

## 4. Ảnh và tài liệu thiết kế

- Không bắt buộc chụp ảnh mỗi vòng hay mỗi task. Chụp khi cần giải thích lỗi khó tái hiện, đối chiếu mockup, kiểm hồi quy thị giác hoặc khi dev yêu cầu. Ảnh tạm ở `.ui-qa/` hoặc `.work/<task-id>/`, không commit.
- Giữ mockup đã duyệt ở G1. Khi trạng thái màn thay đổi, cập nhật §11 của DESIGN.md. Không tạo hoặc cập nhật bộ ảnh sau triển khai trong `design/` khi đóng task hay release.
- Khi cần chụp, chạy công cụ từ root trên profile QA riêng. Route không có dấu / đầu. Seed hiện có gồm new, normal, many, done. Kiểm tra trạng thái thực tế trước khi dùng. Ví dụ cho một route và lệnh so ảnh khi đã có mockup tương ứng.

~~~sh
node scripts/ui-qa/shoot.mjs --route hoc/tra-cuu --states normal --themes light --widths 390
node scripts/ui-qa/compare.mjs <mockup.png> <ảnh-vừa-chụp.png>
~~~

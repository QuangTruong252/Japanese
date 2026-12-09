# Brief QA trình duyệt — <task-id>

Vai trò: **QA trình duyệt** · Đọc trước `docs/workflow/briefs/common.md`. · Thư mục làm việc: `.work/<task-id>/`

## Đầu vào
- Route cần kiểm: `<route>` (không có `/` đầu khi truyền `--route` cho `shoot.mjs`).
- Mockup đã duyệt: `design/<màn>/mockup-vN.png` (nếu có).
- Cần xem thêm: <mục "Cần xem trên trình duyệt" từ báo cáo triển khai hoặc tiêu chí riêng>.

## Quy trình 2 nhịp (tiết kiệm token vision)
1. **Nhịp 1 (bắt lệch nhanh):** Chụp trọng tâm bằng `node scripts/ui-qa/shoot.mjs --route <route> --states normal --themes light --widths 390` (ghép `node scripts/ui-qa/compare.mjs <mockup> <ảnh>` nếu có mockup) để bắt sớm lỗi bố cục, nhãn, màu, tràn chữ.
2. **Nhịp 2 (chốt trước G2):** Chỉ chạy sau khi đã sửa sạch lệch nhịp 1: chụp đủ tổ hợp cần thiết (`--states normal,many --themes light,dark --widths 390,1280` và các trạng thái liên quan trong `DESIGN.md` §12).

## Kiểm
- Đối chiếu các mục áp dụng trong `DESIGN.md` §12 (nhãn, icon, viền, khoảng cách, chữ dài, furigana, dark mode, trạng thái dữ liệu).
- So từng phần với mockup (nếu có).

## Cấm
- Sửa code app, chạy `pnpm build`, tự bật/tắt `pnpm dev`, `git commit`.

## Báo cáo → `.work/<task-id>/qa.md`
- Đường dẫn ảnh đã chụp.
- Danh sách điểm lệch: **mức** (Chặn / Nên sửa / Gợi ý) · `vị trí` · mô tả ngắn. Nếu đạt hết: ghi đúng 1 dòng `OK — không có điểm lệch`.

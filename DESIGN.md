# MaiPace — Ngôn ngữ thị giác v3 "Sách sống"

Chuẩn giao diện **duy nhất** của app. Giá trị token nằm ở `web/src/app/globals.css`; thành phần
ở `web/src/components/PaperKit.tsx`, `FeatureIcon.tsx` và `web/src/components/ui/`. Tham chiếu thị giác đã triển khai:
`design/home/as-built-light.png`, `as-built-dark.png`. Màn cũ khác file này thì file này đúng.

## 1. Tinh thần

Một trang sách giấy có tranh màu nước. Nội dung học (câu tiếng Nhật và nghĩa) là nhân vật chính;
chữ giao diện ít nhất có thể. Mỗi màn có **một** hành động chính rõ ràng; các việc khác là dòng phụ.

## 2. Màu

Dùng token, không hardcode màu trong component (mask `black`/`transparent` là kênh alpha, được phép).
Không thêm màu mới.

| Token | Vai trò |
|---|---|
| `background` / `foreground` | Giấy ngà / mực sumi ấm |
| `card` | Thẻ, dòng giấy |
| `primary` | Đỏ son: nút chính, nhãn nhấn, trạng thái đang chọn |
| `secondary`, `muted` | Kem: nền phụ, khung ảnh nhỏ, nút viên thuốc |
| `muted-foreground` | Chữ phụ, số liệu (đạt ≥ 4.5:1) |
| `accent` / `accent-foreground` | Sakura: ô icon, vùng nhấn nhẹ |
| `border` | Viền mảnh |
| `success`, `warning`, `info`, `destructive` | Phản hồi; dùng làm chữ được trên `background`, `card` và nền 15% của chính nó (`bg-warning/15 text-warning`); **luôn kèm icon** (✓, ✕…), màu không tự mang nghĩa. Ô đáp án chỉ hiện icon; chữ "Đúng"/"Chưa đúng" nằm ở `sr-only` |
| `verb-1..3`, `chart-1..5` | Nhóm động từ, biểu đồ |

Bản tối có bộ giá trị riêng trong `.dark` (không đảo màu tự động). `.theme-light` giữ một vùng ở bản sáng khi app đang tối
(nền đọc Giấy ngà, Trắng); hai bộ sáng dùng chung một khối trong `globals.css`, sửa một chỗ.

Chữ phụ dùng `text-muted-foreground` nguyên độ đậm. Không giảm bằng `/80` hay `/60`: bản sáng còn 3.8:1 và 2.5:1.
Chỉ dấu phân cách trang trí (`aria-hidden`) được nhạt hơn.

## 3. Chữ

| Vai trò | Font | Cách dùng |
|---|---|---|
| Hiển thị (lời chào, tiêu đề lớn) | Noto Serif | `type-page`, `type-title`, `type-subtitle` |
| Câu tiếng Nhật hiển thị lớn | Shippori Mincho | `Furigana` + class `jp-display`, `text-2xl sm:text-3xl font-bold` |
| Giao diện, nhãn, nút, thân | Be Vietnam Pro | mặc định (`font-sans`) |
| Tiếng Nhật cỡ nhỏ (bảng, thẻ, danh sách) | Hiragino / Noto Sans JP | class `jp` (`font-jp`, line-height 2) |

`Furigana` tự gắn `jp` lên phần tử bên trong, nên `jp-display` và cỡ chữ phải truyền **vào prop `className` của `Furigana`**,
không đặt ở thẻ cha (đặt ở thẻ cha thì chữ vẫn ra font sans).

**Vai chữ giao diện** (utility trong `globals.css`, không kèm màu):

| Class | Dùng cho | Giá trị |
|---|---|---|
| `type-page` | Tiêu đề màn (`h1`, đã có trong `PageTitle`) | serif 24 px, 30 px từ `sm` |
| `type-title` | Tiêu đề thẻ hành động chính, sheet, màn kết quả | serif 24 px |
| `type-subtitle` | Tiêu đề thẻ, khối trong trang | serif 20 px |
| `type-section` | Đầu mỗi mục (đã có trong `SectionHeader`) | sans 18 px |
| `text-base` | Thân | sans 16 px |
| `text-sm text-muted-foreground` | Số liệu, chữ phụ | sans 14 px |
| `text-xs` | Nhãn trong viên thuốc, trục biểu đồ, nguồn; nhỏ nhất được dùng | sans 12 px |

Chữ Nhật nhỏ, luôn kèm `jp`: `jp-example` (20 px, câu ví dụ), `jp-vocab` (18 px, từ trong danh sách).
`cn` không nhận ra các tên này nên không gỡ khi trùng: cần cỡ khác thì bỏ vai chữ, viết thẳng `text-*`.

Font tự host qua `@fontsource` (offline-first); không gọi Google Fonts.

## 4. Luật chữ (toàn app)

**Ngắt dòng tiếng Nhật.** Chỉ xuống dòng tại dấu cách có trong dữ liệu; mỗi cụm giữa hai dấu cách
không bị ngắt (`電車で 会社へ / 行きます。`, không bao giờ `行き / ます。`). `Furigana` đã xử lý;
không tự ngắt câu tiếng Nhật ở chỗ khác.

**Chữ dài.** Hàng nhãn + chữ dài xếp chồng khi thiếu chỗ (`flex-wrap`), căn trái, rộng hết. Không cắt
hay `line-clamp` nội dung học. Icon và chevron của hàng giữ kích thước, căn giữa theo cả khối chữ. Furigana phóng to
(`--furigana-scale` 1.5) không được làm vỡ bố cục.

**Chữ giao diện tối giản.**
- Lời chào một dòng theo giờ ("Chào buổi sáng"); không câu phụ, không câu động viên.
- Không đoạn giải thích dưới tiêu đề. Hướng dẫn chỉ hiện khi người học yêu cầu.
- Nhãn ≤ 4 từ. Chữ phụ tối đa một dòng ngắn và chỉ khi mang dữ liệu ("12 mục đến hạn", "Câu 3/10").
- Trạng thái xong: một tiêu đề ngắn, không đoạn văn.
- Nghĩa tiếng Việt của câu tiếng Nhật là nội dung học, luôn giữ.
- Bỏ một dòng chữ mà người học vẫn biết làm gì tiếp → bỏ.

## 5. Bố cục

- Mobile trước, kiểm ở 360 và 390 px. Vùng nội dung: `page-shell` (rộng tối đa 1024 px, lề ngang 16/24/32 px). Màn tổng quan
  thêm `page-shell-wide` (1200 px từ `lg`); màn một cột thêm `max-w-3xl`.
- Khung (`AppNav` + layout lo; trang cuộn trong `#app-scroll-container`, không phải `window`):
  - `< md` (dưới 768): thanh đầu gồm logo, tìm kiếm và hồ sơ; hồ sơ mở Tiến độ, Thống kê, Tài khoản, Cài đặt. Thanh dưới gồm Hôm nay · Học bài · Luyện tập · Ôn tập · Tra cứu.
  - `md` (768–1023): rail trái 80 px (icon trên nhãn; tìm, giao diện, cài đặt, hồ sơ ở đáy).
  - `lg` (≥ 1024): sidebar 240 px (ô tìm `Ctrl K`, mục chọn nền sakura + `Ribbon`, ba shortcut dưới Luyện tập: Bài tập · Nghe mỗi ngày · Luyện viết; Tiến độ và Cài đặt có nhãn ở đáy).
- Ba khuôn màn rộng, chọn theo việc của màn:
  - **Bento** (màn tổng quan: Bảng tin, Ôn tập, Luyện tập, Tra cứu, Cá nhân, Thống kê): `BentoGrid` + `Tile`, 2 cột ở
    `md`, 12 cột ở `lg`. Ở 1280×800 thấy hết việc chính không cần cuộn.
  - **Sách mở** (màn nội dung và tra cứu: Học bài, Chi tiết bài, Ngữ pháp, Kanji, Kana, Động từ, Bảng, Luyện viết,
    Cài đặt): `BookSpread`, danh sách/mục lục một trang, chi tiết trang kia dính khi cuộn; dưới `lg` một trang.
  - **Sân khấu** (màn phiên toàn màn hình): nội dung giữa ≤ 760 px, không điều hướng, không trang trí.
- Mật độ: **thấp** ở màn phiên (một việc một màn); **vừa** ở tổng quan và bài học; **cao** ở tra cứu, danh sách,
  bảng, thống kê, cài đặt (hàng 44–56 px, lưới dày, chi tiết cạnh danh sách trên PC thay vì rời trang).
- Kiểm 768, 1024 (hẹp nhất có sidebar) và 1280. Nút và ô không kéo giãn quá ~640 px.
- Khoảng cách, chỉ dùng các bậc này (không đặt tên riêng để `cn` vẫn gỡ được khi nơi gọi ghi đè, ví dụ `p-0` trên `Tile`):

  | Chỗ | Bậc |
  |---|---|
  | Icon với chữ, trong viên thuốc | `gap-1.5` |
  | Giữa các dòng, chip | `space-y-2` / `gap-2` |
  | Icon với nội dung trong dòng; tiêu đề mục với nội dung | `gap-3` / `mb-3` |
  | Các khối trong một thẻ; ô lưới ở `md` | `gap-4` |
  | Khối lớn trong trang mật độ cao | `space-y-6` |
  | Giữa các mục | `space-y-8` |
  | Trong dòng / trong thẻ | `px-4 py-3` / `p-5 sm:p-6` |
- Bo góc theo cỡ khối: ô icon, nút nhỏ `rounded-lg` (10 px); dòng, nút chính, ô nhập `rounded-xl` (14 px); `Tile`, popover
  `rounded-2xl` (16 px); sheet `rounded-t-3xl` (24 px); chip, nút tròn `rounded-full`.
- Độ nổi: mặc định phẳng, chỉ có viền. `shadow-xs` cho ô đang chọn; `shadow-tile` cho `Tile`; `shadow-lg` cho popover;
  `shadow-panel` cho khối cố định ở đáy; `shadow-sheet` cho sheet. Không viết `shadow-[…]` mới.
- Vùng chạm tối thiểu 44 px. Không lồng thẻ trong thẻ.
- Thanh cuộn ẩn ở mọi phần tử bằng một quy tắc chung (`globals.css`), cuộn chuột/chạm/bàn phím vẫn chạy; không gắn class ẩn từng chỗ. Vùng cuộn dọc của màn phiên và sheet thêm `scroll-fade`: mép trên/dưới mờ dần chỉ khi còn nội dung theo hướng đó (trình duyệt chưa hỗ trợ thì không mờ). Vùng cuộn focus được dùng vòng focus `ring-inset` vì mặt nạ mờ cắt phần vẽ ra ngoài khung.

Điều hướng học (G1 duyệt 2026-10-27, `design/navigation/`): Home có bốn lối luyện cố định;
Luyện tập là danh mục phương thức, Bài tập là màn cấu hình riêng có quay lại. Không đặt danh mục
phương thức trên các tùy chọn cấu hình mobile. Hội thoại giữ ngữ cảnh bài học, tra cứu và ôn theo lịch
có đích chính riêng. Nhãn phụ “Chép chính tả” dùng để phân biệt Nghe mỗi ngày với Nghe chọn đáp án.

## 6. Thành phần

**Mặt giấy.** `surface` (viền mảnh, nền `card`, bo 14 px) là nền của mọi dòng, ô chọn và khối nhỏ; dùng được trên `div`,
link, nút, `label`. Trước khi tự ghép `surface`, xem `ListRow`, `PartRow`, `Tile` đã đủ chưa.

Trong `PaperKit.tsx`:

| Thành phần | Dùng khi | Ghi chú |
|---|---|---|
| `SoftScene` | Tranh đầu màn | Mép trên và dưới xé giấy có viền xơ sáng (`.paper-tear`); khối chữ ngay dưới chỉ lấn `-mt-1.5`, không che mép xé. Khối giấy đè lên chân tranh dùng `.paper-tear-above` (đặt `--tear-paper` bằng màu khối). Tràn mép trên mobile: `-mx-4 w-[calc(100%+2rem)] sm:mx-0 sm:w-full`. Chiều cao và `object-position` theo màn để không cắt mặt nhân vật. |
| `PaperCloud` | Chữ đặt trên/sát tranh | Nền giấy mờ viền sau khối chữ; tự đổi theo theme. |
| `TornCard` | **Một** hành động chính của màn | Mép giấy xé mềm lồi lõm cả 4 cạnh (mask 9 mảnh) kèm viền xơ sáng, quầng accent góc trên phải. Bản tối là giấy Kraft tối (nền `oklch(0.255 0.026 62)`, quầng `oklch(0.32 0.04 60 / 0.5)`, xơ `oklch(0.33 0.03 62)`; chữ ≥ 5.7:1). Nhãn nhỏ trong thẻ: serif đỏ dạng `/ Hôm nay /`. |
| `SectionHeader` | Đầu mỗi mục | Tiêu đề sans + nút viên thuốc tùy chọn ("Xem tất cả ›"). |
| `ListRow` | Việc phụ, danh sách điều hướng | Ô icon 36 px (icon 24 px), tiêu đề, chữ phụ, chevron; cả dòng là link. |
| `PartRow` | Các phần của bài | Ô icon 40 px, tiêu đề + số liệu cùng hàng (số liệu `text-sm text-muted-foreground`), ảnh nhỏ 48 px trong khung `bg-secondary`. |
| `ListRow` (nút) | Việc phải chạy trước khi đi tiếp | Như `ListRow` nhưng không có `href` → render `<button>` (ví dụ ghi nháp rồi mới điều hướng). |
| `PageTitle` | Đầu màn không có tranh | Nút quay lại (`BackLink`) cho trang con, tiêu đề serif, một dòng số liệu. Màn có tranh thì dùng `SoftScene` + `PaperCloud` như Home. |
| `BackLink` | Quay lại từ trang con | Chữ nhỏ xám `‹ …` trên thanh cao 44 px dính đầu vùng cuộn (`sticky top-0`, nền `bg-paper` cùng vân giấy với trang), luôn bấm được dù đã cuộn xa. Màn có tranh đặt nó trước `SoftScene`. Thanh dính khác trên cùng trang đặt `top-11` để nằm dưới. |
| `Chip` | Lọc, chọn nhanh | Viên thuốc cao 44 px, `aria-pressed`; chọn = nền sakura chữ đỏ. Hàng chip xuống dòng hoặc cuộn ngang, không co chữ. |
| `BentoGrid` / `Tile` | Lưới thẻ màn tổng quan (`md`+) | `Tile span={4–12}` cột ở `lg`, `full` chiếm 2 cột ở `md`; `bleed` bỏ padding khi nội dung tràn mép; `interactive` thêm vệt sáng theo chuột. Dưới `md` không áp lưới. |
| `BookSpread` | Hai trang sách (`lg`+) | `leftWidth` `narrow` (trang trái tối thiểu 16.5rem) hoặc `wide`; `sticky` giữ một trang khi cuộn, `stickyTop` khi có `BackLink` dính. Dưới `lg` xếp dọc. |
| `Ribbon` | Mục đang chọn trong mục lục, sidebar | Dải đỏ đuôi chữ V ở mép trái; cha `relative`. |
| `Ticket` | Hành động chính dạng "vé" (tạo phiên) | Như `TornCard` + đường đục lỗ và nhãn `/ … /`. Thay cho `TornCard`, không dùng cả hai trên một màn. |
| `Kbd` | Gợi ý phím tắt | Chỉ hiện khi có chuột (`hover:hover`), trừ `always`. |
| `CountUp` (`PaperMotion.tsx`) | Số lớn ở ô số liệu | Chạy một lần khi hiện; giảm chuyển động thì hiện ngay. |
| `Tabs`, `TabsList`, `TabsTab`, `TabsPanel` (`ui/tabs.tsx`) | Chia nội dung một trang dài thành vài phần ngang hàng | Track nền `secondary` viền mảnh, ô bằng nhau cao 44 px, nhãn chỉ chữ (không số, không icon); ô chọn nền `card` chữ đỏ đậm, không nền đỏ đặc. Phím mũi tên chuyển ô, Enter chọn. Mỗi tab là một URL riêng thì dùng link trong `nav`. Ở Chi tiết bài: dính đầu vùng cuộn, dưới `BackLink` (`sticky top-11`, nền `background/95`); thanh phụ của panel (số liệu + nút icon) dính cùng. Panel ẩn vẫn render; hash URL chọn tab. |

Thành phần dùng chung khác:
- `Sheet` (`ui/sheet.tsx`): tờ giấy trượt từ đáy, rộng tối đa 760 px, không phủ nền. Ghép `SheetContent` > `SheetHeader` +
  `SheetBody` (phần cuộn) + `SheetFooter` (nút chốt, tùy chọn). Trang phía sau vẫn cần dùng (tra từ, hồ sơ) thì
  `modal={false}`. Việc phải trả lời mới đi tiếp thì dùng `AlertDialog`, không dùng sheet.
- `StepProgress` (`ui/progress.tsx`): thanh tiến độ phiên học, cao 6 px. `step` là câu đang làm, `done` là số câu đã xong; đếm từ hay chữ thì truyền `valueText`.
  Phần trăm của một việc dài (bài học, tải gói) dùng `Progress`.
- `SettingSwitch`, `SegmentedControl` (`components/settings/`): bật tắt; chọn một trong vài giá trị ngắn.
- Nút chính: `buttonVariants({ size: 'quiz' })` (cao 48 px, `rounded-xl`, đỏ son), chữ + `ArrowRight`.
  Nút phụ: `outline` hoặc `ghost`; xóa dữ liệu: `destructive`. Các cỡ khác của `Button` thấp hơn 44 px, dùng trên màn
  chạm phải thêm `min-h-11`. Không tạo button mới.
- `VocabNote`: ghi chú của từ. Mỗi câu một dòng; câu mẫu gồm nhãn nhỏ và câu Nhật đủ động từ ở dòng riêng, không dùng `〜` thay động từ.
- `VerbGroupBadge`: nhóm động từ = viên thuốc nền `secondary`, chấm màu `verb-N`, chữ màu chữ chính (màu verb-N không đủ tương phản làm chữ).
- `SpeakButton`: tròn 44 px, nền `secondary`, viền, icon `primary` (truyền qua `className`).
- `SearchTrigger variant="bar"`: ô tìm; nút "Bảng tra" nằm trong ô, mép phải.
- `Illustration` cho mọi ảnh; `Skeleton` giữ chiều cao khi đang tải, không nhảy bố cục.
- Mỗi màn chỉ **một** nút đỏ đặc. Hành động lặp theo dòng (Luyện, Xem bài…) dùng `outline`/`ghost`.
- Ô số liệu: nhãn nhỏ + số lớn + đơn vị; không đặt nút hay link bên trong ô.

## 7. Icon

- `FeatureIcon` (`<FeatureIcon name="kanji" className="size-6 text-primary" />`): màu theo `currentColor`,
  cỡ theo `size-*`, dùng từ 24 px. Có `title` khi icon đứng một mình mang nghĩa.
- **Hai bộ, không dùng lẫn:**
  - Icon thẻ (thành phần học): `vocab`, `grammar`, `listening`, `reading`, `kanji`, `kana`, `verbs`,
    `lesson`, `review`, `practice`, `lookup`, `weak-points`, `home`.
  - Thanh điều hướng: `nav-home`, `nav-lesson`, `nav-practice`, `nav-review`, `nav-lookup`.
- Icon chức năng chung (chevron, mũi tên, đồng hồ, loa, kính lúp trên thanh đầu…) dùng Lucide.
- Icon đặt cạnh Lucide phải cùng độ đậm và cùng cỡ thị giác. Thêm icon: `artwork/icons/README.md`.

## 8. Ảnh minh họa

- Phong cách màu nước "phố giấy" (`artwork/illustrations/STYLE.md`). Không có chữ trong ảnh.
- Tranh đầu màn: cover của bài đang học. Ảnh nhỏ cho hàng phần bài: ảnh thật của bài, không có
  thì dùng `ui/sections/*`. Trạng thái (xong, trống): `ui/states/*`.
- Ảnh trang trí: `alt: { vi: '' }`. Không suy URL ảnh từ id/từ/số bài; chỉ dùng tham chiếu có trong dữ liệu.
- Bản tối: tranh giảm sáng `dark:brightness-[0.88]` (đã có trong `SoftScene`).
- Ảnh mới tạo qua pipeline `artwork/illustrations/`, không đặt file tay vào `public/`.

**Tranh phải mang nội dung** (nhất là ở tablet/PC, nơi dễ lấp chỗ trống bằng tranh):
- Chỉ dùng tranh gắn với đúng một bài, từ, mẫu câu, tình huống hội thoại hoặc trạng thái. Không dùng tranh cảnh để
  lấp ô (bàn học, chồng sách, đồng hồ, phố trong từng thẻ).
- Mỗi màn tối đa **một tranh lớn**, chỉ ở màn của một bài (Bảng tin, Học bài, Chi tiết bài, Ngữ pháp, Hội thoại).
  Tranh lặp trong danh sách là ảnh nhỏ 48–64 px (thẻ từ vựng tối đa ~120 px). Riêng mặt sau flashcard:
  ảnh gợi nghĩa rộng 208 px trên mobile (cao 160–208 px theo chiều cao màn), tối đa 280 px trên PC;
  giữ toàn bộ hình, không crop.
- Màn công cụ (tra cứu, kanji, kana, động từ, bảng, luyện viết, thống kê, cài đặt) lấy chữ làm hình: Mincho cỡ lớn,
  số serif, biểu đồ. Không tranh.
- Màn phiên: không tranh ngoài gợi ý của câu hỏi (mặt sau thẻ từ, câu có ảnh trong dữ liệu).

**Điểm nhấn** (trang trí nhẹ cho màn có sức sống, không phải lớp phủ):
- Bộ cố định `ui/decor/*`: cành hoa anh đào (trái, phải), cụm cánh hoa, băng washi.
- Tối đa 1–2 mỗi màn; màn mật độ cao tối đa 1; màn phiên 0 (màn kết quả được 1).
- Đặt ở chỗ trống tự nhiên: cạnh tiêu đề trang, ló sau góc thẻ hành động chính, khoảng trống cuối trang/panel, trạng
  thái rỗng. Không đặt trên lưới, bảng, biểu đồ, danh sách, ô nhập, điều hướng hay sau chữ.
- 64–140 px, hơi trong (~70–85%), dark giảm sáng; `aria-hidden`, `alt=""`, `pointer-events-none`, định vị tuyệt đối
  (không đổi bố cục); chỉ hiện khi đủ chỗ (thường từ `lg`), mobile không thêm. Đứng yên.

## 9. Chuyển động

**Thời lượng:** `duration-150` cho phản hồi tại chỗ (hover, nhấn, bật tắt, đóng lớp phủ); `duration-250` cho thứ di chuyển hoặc
xuất hiện (sheet, hộp thoại, chuyển trang, thanh tiến độ), kèm `ease-smooth-out`. Không thêm bậc khác.

Chỉ để phản hồi và một chút sức sống "sách sống"; mọi chuyển động tắt khi `prefers-reduced-motion: reduce`, hiệu ứng
hover chỉ cho chuột (`(hover: hover) and (pointer: fine)`), chỉ `transform`/`opacity`, không làm nhảy bố cục.
- Có sẵn: chuyển trang (`PageTransition`), rung báo sai `animate-jp-shake`, lật thẻ flashcard, easing `ease-smooth-out`.
- Màn rộng: vệt sáng theo chuột trên `Tile interactive` (`.spotlight`), nghiêng nhẹ ≤ 4° khi hover bìa (`.tilt-hover`),
  số chạy một lần (`CountUp`), hai tờ giấy lệch sau thẻ (`.paper-stack`,
  tĩnh).
- Không dùng: nền WebGL, hiệu ứng con trỏ toàn trang, kính mờ, gooey, animation lặp vô hạn.

## 10. Accessibility

- Tương phản: chữ thân ≥ 4.5:1, chữ lớn ≥ 3:1, kể cả chữ trên `PaperCloud`, ở cả hai theme.
- Focus thấy được: `focus-visible:ring-3 focus-visible:ring-ring`. Mọi thao tác dùng được bằng bàn phím.
- Nút chỉ có icon phải có `aria-label`. Icon trang trí `aria-hidden`.

## 11. Trạng thái màn

| Màn | Trạng thái | Mockup |
|---|---|---|
| Lộ trình N4 `/lo-trinh` | **v3** — G1 duyệt 17/12/2026, tổng quan và mở chặng. Chưa triển khai | [Quy tắc chung cho các màn Lộ trình và hai mockup](design/lo-trinh/README.md) |
| Kiểm tra bài 1–14 `/lo-trinh/tuan-0` | **v3** — đã code 18/12/2026 theo khuôn màn Lộ trình, không có mockup riêng, chờ G2. Từ 21/12/2026 nằm ở đầu tuần 1: lối vào và hàng đợi "Ôn theo kết quả" hiện dưới "Việc hôm nay" (không còn là khối riêng trước ngày bắt đầu) | — |
| Hôm nay `/`, AppNav | **v3** — nav G1 đã duyệt 2026-10-27, chờ review G2 đợt nav. Người đã vào Lộ trình dùng cùng thẻ có tranh (bố cục duyệt 22/12/2026, chờ G2) | `design/navigation/`, tham chiếu trước: `design/home/` |
| `/hoc` | **v3** — G2 đã duyệt 2026-10-20 (lộ trình thẻ tranh so le, không có mockup ảnh) | `design/hoc/sketch-lo-trinh.png`, `as-built-*` |
| `/hoc/[so]` | **v3** — G2 đã duyệt 2026-10-19 (tab Từ vựng · Ngữ pháp, lưới/danh sách) | `design/bai/mockup-v2-*` |
| `/hoc/[so]/tu-vung` | **v3** — G2 trước đã duyệt; cập nhật mặt sau flashcard 2026-11-04 theo G1: ảnh lớn, câu kana riêng hàng, bản dịch nền nhẹ không nhãn, ẩn thanh cuộn nhưng vẫn cuộn được; chờ G2 cho thay đổi này | `design/tu-vung/` |
| Tab Ngữ pháp ở `/hoc/[so]` | **v3** — đã code 29/12/2026 theo yêu cầu người dùng, chờ G2. Danh sách mở/thu (`GrammarAccordion`): mẫu đầu mở sẵn, mở được nhiều mẫu cùng lúc; mở ra có tranh, nút lưu, giải thích, ví dụ, câu trong hội thoại; tiêu đề mẫu đang đọc dính dưới thanh tab, bấm để thu | — |
| `/hoc/[so]/ngu-phap/[id]` | **v3** — G2 đã duyệt 2026-10-22 (giải thích mở sẵn dưới mẫu câu, mẫu câu chia ô màu `chart-1/3/4/5`, ví dụ gạch chân cùng màu). Đích của tìm kiếm, sổ tay, điểm yếu, lộ trình | `design/ngu-phap/` |
| `/hoc/[so]/bai-tap` (Bài tập bài N, 6 phần) | **v3** — G2 đã duyệt. Lệch mockup có chủ ý: thẻ "Tiếp theo" không có câu mẫu (lộ đáp án nghe chép), trạng thái chữ + ✓ không nền màu, icon `FeatureIcon` | `design/bai-tap/mockup-v2-hub.png` |
| Trợ từ & câu kiểu sách (điền chỗ trống, ghép cặp trong phiên Bài tập) | **v3** — G2 đã duyệt. Đề hội thoại vẽ từng dòng theo người nói | `design/bai-tap/mockup-v2-fill.png`, `mockup-v2-fill-wrong.png`, `mockup-v2-match.png` |
| `/luyen-tap/nghe-hieu` (chọn bài, số câu) | **v3** — theo khuôn Dịch phản xạ (`/luyen-tap/dich-cau`), không có mockup riêng | — |
| `/luyen-tap/nghe-hieu/phien` | **v3** — G2 đã duyệt | `design/bai-tap/mockup-v2-nghe-hieu.png`, `mockup-v2-nghe-hieu-dung.png` |
| Phản hồi sau khi trả lời (mọi phiên luyện, ôn, nghe, dịch, đọc) | **v3** — dùng chung `AnswerPanel`: trạng thái, câu hoàn chỉnh khi màn hình chưa hiện, **Vì sao**, **Lựa chọn của bạn**, nút `Tiếp tục` / `Xem kết quả`. Không lặp câu, bản dịch hay đáp án đã thấy ở đề và phương án. Kiểm tra chốt bài chỉ hiện ở màn kết quả | Yêu cầu của người dùng 28/12/2026 |
| Phản hồi ghép cặp (khối cặp sai trong phản hồi, kết quả phiên, Điểm yếu) | **v3** — G2 đã duyệt | `design/luyen-tap/mockup-matching-feedback-{A,B}.png` |
| `/luyen-tap`, `/luyen-tap/bai-tap`, `/luyen-tap/hoi-thoai` | **v3** — nav và tách màn mobile G1 đã duyệt 2026-10-27, chờ review G2 | `design/navigation/` |
| `/on-tap`, `/on-tap/diem-yeu` | **v3** — G2 đã duyệt. Khối "Hay nhầm" và chi tiết cặp (`?pair=`) ở Điểm yếu: đã code 24/12/2026, không có mockup ảnh, chờ G2 | `design/on-tap/` |
| `/luyen-tap/phien`, `/on-tap/phien` | **v3** — G2 đã duyệt | `design/phien/` |
| `/luyen-viet`, `/luyen-viet/phien` | **v3** — kana và kanji: G2 đã duyệt 2026-10-21 | `design/luyen-viet/` |
| `/nghe-moi-ngay`, `/nghe-moi-ngay/phien` | **v3** — đã triển khai, chờ người dùng review G2 | — |
| `/luyen-tap/dich-cau`, `/luyen-tap/dich-cau/phien` | **v3** — đã code, chờ G2 | `design/dich-cau/` |
| `/luyen-tap/doc-hieu` (danh sách) | **v3** — đã code, chờ G2. Ô tìm (không mockup, task nhỏ) dưới dải Nhân vật: đang tìm thì bỏ phạm vi, thẻ ngoài phạm vi có chip "Ngoài phạm vi" | `design/reading/mockup-v2-danh-sach.png` |
| `/luyen-tap/doc-hieu/phien` — hội thoại | **v3** — đã code, chờ G2. Bố cục phiên: header gọn sticky (không ảnh bìa), một vùng cuộn, đáy cố định gồm thanh công cụ + panel câu hỏi trượt lên | `design/reading/mockup-v3-phien-{mo,thu-gon}.png` (bố cục), `mockup-v2-hoi-thoai-{phien-dark,phien-tra-tu}.png` (bubble), as-built: `design/reading/as-built-{light,dark,mo-dark}.png` |
| `/luyen-tap/doc-hieu/phien` — đoạn văn | **v3** — đã code, chờ G2. Cùng bố cục phiên như hội thoại. Lệch mockup có chủ ý: văn bản liền, không hàng đánh số (theo góp ý người dùng) | `design/reading/mockup-v2-doan-van-{phien-light,phien-dark,tra-tu}.png` |
| Kết quả Luyện đọc (trong `/luyen-tap/doc-hieu/phien`) | **v3** — đã code, chờ G2 | `design/reading/mockup-v2-{hoi-thoai,doan-van}-ket-qua.png` |
| Sheet Cài đặt đọc (cỡ chữ, nền, font, tốc độ đọc, giọng đọc đoạn văn) | **v3** — đã code, chờ G2. Icon mở sheet là `ALargeSmall` | `design/reading/mockup-v2-cai-dat-doc.png` |
| Sheet hồ sơ nhân vật (chạm avatar nhân vật `main` trong hội thoại bài học/Luyện đọc; dải "Nhân vật" ở danh sách Luyện đọc) | **v3** — đã code, chờ G2. Không phủ nền (như sheet tra từ: viền trên + bóng), chạm ngoài thì đóng. Tên dùng `.jp-display` (Mincho), tên người không phóng khi hover (`zoomable={false}`); đoạn giới thiệu chữ không chân, phân cách gạch ngắn | `design/reading/mockup-v1-nhan-vat-{sheet,hub,hub-sheet}.png` (kiểu chữ theo `sheet`) |
| Tra cứu `/hoc/tra-cuu` và trang con | **v3** — G2 đã duyệt | `design/tra-cuu/` |
| `/ca-nhan`, `/ca-nhan/thong-ke` | **v3** — G2 đã duyệt | `design/ca-nhan/` |
| `/cai-dat`, `/cai-dat/audio` | **v3** — G2 đã duyệt | `design/cai-dat/` |

G2 đợt mobile đã duyệt ngày 09/10/2026, tablet và PC ngày 23/10/2026. Xem [danh mục tham chiếu cũ](design/README.md).

Luyện đọc lệch mockup có chủ ý: nút loa dùng `SpeakButton` chung (không vẽ riêng như mockup); phiên đoạn văn
hiển thị văn bản liền, mockup `mockup-v2-doan-van-*` còn hàng đánh số nên không còn đúng ở điểm này. Header phiên
không dùng ảnh bìa (người dùng chọn bỏ để nhường chỗ cho bài đọc), khác header ảnh của `mockup-v3-phien-mo`; ảnh bìa
chỉ còn ở thẻ danh sách và màn kết quả. Kết quả: đáp án lên đầu, hai nút cuối dính đáy, không còn khối "Nguồn".

Cập nhật bảng khi màn đổi trạng thái. Không còn thành phần legacy; màn mới tham chiếu Home (`DashboardContent.tsx`) và `PaperKit.tsx`.

### Mẫu cũ còn trong màn

Token và thành phần ở §2–§6 đã có trong code; các màn dưới đây còn viết tay. Sửa màn nào thì chuyển màn đó, xong thì xóa dòng.

| Còn viết tay | Thay bằng | Ở đâu |
|---|---|---|
| `rounded-xl border border-border bg-card` | `surface` | Khoảng 95 chỗ, hầu hết các màn |
| `mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-8` | `page-shell` | Đầu hầu hết các trang |
| Tiêu đề ghép `font-serif text-2xl/xl font-semibold`, `text-lg font-semibold` | `type-*` | Khoảng 90 tiêu đề |
| Công tắc tự dựng | Phần nút của `SettingSwitch` | `KanjiGrid` |
| `shadow-[…]` | `shadow-tile`, `shadow-panel` | `RoadmapMap`, `ReadingRunner` |
| `duration-200` | `duration-150` hoặc `duration-250` | 6 chỗ |
| Vòng focus `ring-ring/50`, `ring-primary/60` | `ring-ring` (§10) | `ui/button`, `ui/toggle`, vài màn |

## 12. Kiểm tra giao diện

Điều phối gửi link theo tình huống để dev đánh giá UX ngay khi luồng dùng được. Agent kiểm hồi quy theo [mức rủi ro](docs/workflow/ui-qa.md). Không yêu cầu chụp lại từng lần sửa.

Khi kiểm đầy đủ trên bản tích hợp ổn định, áp dụng các mục sau cho màn bị ảnh hưởng.

- Độ rộng 360, 390, 768, 1280 px, theme sáng và tối.
- Trạng thái mới, bình thường, nhiều việc, xong, đang tải và lỗi nếu màn hỗ trợ.
- Chữ dài, furigana 1.5×, cuộn, vùng sticky, bàn phím, focus và reduced motion.
- So nhãn, icon, viền, khoảng cách, màu, hình ảnh và hành vi với thiết kế đã duyệt nếu có. Sửa hoặc ghi lý do giữ điểm lệch trước G2.

Khi màn đổi trạng thái, cập nhật §11. Không cần ảnh sau triển khai để chốt G2.

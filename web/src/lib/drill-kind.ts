// Tách khỏi drills.ts để nhận diện loại câu không kéo kho drills.json (~50 KB gz) vào màn không cần.
/** Câu bài tập kiểu sách mang id `drill-*`; chỉ phần "Trợ từ & câu" của Bài tập bài N được lấy chúng. */
export const isDrill = (q: { id: string }): boolean => q.id.startsWith('drill-');

/** Câu đề là kanji, chọn cách đọc: `mc-read-*` của từ vựng và drill `reading` (id `dNN-read-NN`). */
export const isKanjiReading = (q: { id: string }): boolean => q.id.startsWith('mc-read-') || /^drill-d\d+-read-/.test(q.id);

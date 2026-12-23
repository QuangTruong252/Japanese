-- ==============================================================================
-- 0004_lesson_set_n4.sql — Cho lesson_set_results nhận điểm của bài N4 (Minna II, bài 26–50)
-- Chạy sau 0002 và 0003. An toàn chạy lại nhiều lần (idempotent).
-- ==============================================================================

ALTER TABLE public.lesson_set_results
  DROP CONSTRAINT IF EXISTS lesson_set_results_lesson_check,
  ADD CONSTRAINT lesson_set_results_lesson_check
    CHECK (lesson BETWEEN 1 AND 50);

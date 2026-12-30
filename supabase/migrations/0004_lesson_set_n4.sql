ALTER TABLE public.lesson_set_results
  DROP CONSTRAINT IF EXISTS lesson_set_results_lesson_check,
  ADD CONSTRAINT lesson_set_results_lesson_check
    CHECK (lesson BETWEEN 1 AND 50);

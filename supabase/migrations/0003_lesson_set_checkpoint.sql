ALTER TABLE public.lesson_set_results
  DROP CONSTRAINT IF EXISTS lesson_set_results_part_check,
  ADD CONSTRAINT lesson_set_results_part_check
    CHECK (part IN ('vocab', 'particles', 'conjugation', 'grammar', 'dictation', 'comprehension', 'translation', 'reading', 'checkpoint'));

-- ==============================================================================
-- 0002_lesson_set.sql — Đồng bộ điểm và dấu "đã làm" của Bài tập bài N giữa các máy
-- Mỗi (bài, phần) một hàng: kết quả phiên hoàn thành gần nhất. Client kéo cả bảng (tối đa 25 x 6 hàng) và
-- đẩy kết quả suy từ phiên trên máy, nên không cần con trỏ hay hàng đợi. Chạy lại an toàn.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.lesson_set_results (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson INT NOT NULL CHECK (lesson BETWEEN 1 AND 25),
  part TEXT NOT NULL CHECK (part IN ('vocab','grammar','dictation','comprehension','translation','reading')),
  session_id TEXT NOT NULL,
  correct INT NOT NULL CHECK (correct >= 0),
  total INT NOT NULL CHECK (total > 0),
  completed_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, lesson, part),
  CONSTRAINT lesson_set_correct_not_exceed_total CHECK (correct <= total)
);

ALTER TABLE public.lesson_set_results ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can only read/write their own lesson set results" ON public.lesson_set_results;
CREATE POLICY "Users can only read/write their own lesson set results" ON public.lesson_set_results
  FOR ALL USING (auth.uid() = user_id);

-- Last-Write-Wins theo completed_at: kết quả cũ hơn hoặc bằng không ghi đè.
CREATE OR REPLACE FUNCTION public.sync_lesson_set_results(rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  current_user_id UUID := auth.uid();
  r jsonb;
  applied_count INT := 0;
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  FOR r IN SELECT * FROM jsonb_array_elements(rows) LOOP
    INSERT INTO public.lesson_set_results (
      user_id, lesson, part, session_id, correct, total, completed_at
    ) VALUES (
      current_user_id,
      (r->>'lesson')::INT,
      r->>'part',
      r->>'sessionId',
      (r->>'correct')::INT,
      (r->>'total')::INT,
      (r->>'completedAt')::TIMESTAMPTZ
    )
    ON CONFLICT (user_id, lesson, part) DO UPDATE
    SET
      session_id = EXCLUDED.session_id,
      correct = EXCLUDED.correct,
      total = EXCLUDED.total,
      completed_at = EXCLUDED.completed_at,
      updated_at = NOW()
    WHERE lesson_set_results.completed_at < EXCLUDED.completed_at;

    IF FOUND THEN
      applied_count := applied_count + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('status', 'ok', 'applied', applied_count);
END;
$$;

-- sync_practice giữ nguyên bản 0001, chỉ thêm DELETE lesson_set_results ở nhánh wipe account và import thay thế,
-- để "thay thế" không để lại dấu "đã làm" cũ trên máy chủ.
CREATE OR REPLACE FUNCTION public.sync_practice(payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  current_user_id UUID := auth.uid();
  kind TEXT := payload->>'kind';
  item_record jsonb;
  session_record jsonb;
  applied_count INT := 0;
  skipped_count INT := 0;
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Xử lý lệnh xóa (Wipe)
  IF kind = 'wipe' THEN
    IF payload->>'scope' = 'account' THEN
      DELETE FROM public.review_items WHERE user_id = current_user_id;
      DELETE FROM public.practice_sessions WHERE user_id = current_user_id;
      DELETE FROM public.lesson_set_results WHERE user_id = current_user_id;
      RETURN jsonb_build_object('status', 'ok', 'action', 'wiped_account');
    END IF;
    RETURN jsonb_build_object('status', 'ok', 'action', 'wiped_local_ignored');
  END IF;

  -- Xử lý import chế độ Thay thế (Replace)
  IF kind = 'import' AND (payload->>'replaced')::boolean = true THEN
    DELETE FROM public.review_items WHERE user_id = current_user_id;
    DELETE FROM public.practice_sessions WHERE user_id = current_user_id;
    DELETE FROM public.lesson_set_results WHERE user_id = current_user_id;
  END IF;

  -- Ghi các phiên luyện tập (Practice Sessions) - Idempotent
  IF payload ? 'session' THEN
    session_record := payload->'session';
    INSERT INTO public.practice_sessions (
      id, user_id, selected_lessons, exercise_types,
      total_questions, correct_count, duration_seconds, created_at
    ) VALUES (
      (session_record->>'id')::UUID,
      current_user_id,
      ARRAY(SELECT jsonb_array_elements_text(session_record->'selectedLessons')::INT),
      ARRAY(SELECT jsonb_array_elements_text(session_record->'exerciseTypes')),
      (session_record->>'totalQuestions')::INT,
      (session_record->>'correctCount')::INT,
      (session_record->>'durationSeconds')::INT,
      (session_record->>'createdAt')::TIMESTAMPTZ
    ) ON CONFLICT (id) DO NOTHING;
  END IF;

  IF payload ? 'sessions' THEN
    FOR session_record IN SELECT * FROM jsonb_array_elements(payload->'sessions') LOOP
      INSERT INTO public.practice_sessions (
        id, user_id, selected_lessons, exercise_types,
        total_questions, correct_count, duration_seconds, created_at
      ) VALUES (
        (session_record->>'id')::UUID,
        current_user_id,
        ARRAY(SELECT jsonb_array_elements_text(session_record->'selectedLessons')::INT),
        ARRAY(SELECT jsonb_array_elements_text(session_record->'exerciseTypes')),
        (session_record->>'totalQuestions')::INT,
        (session_record->>'correctCount')::INT,
        (session_record->>'durationSeconds')::INT,
        (session_record->>'createdAt')::TIMESTAMPTZ
      ) ON CONFLICT (id) DO NOTHING;
    END LOOP;
  END IF;

  -- Ghi các mục ôn tập (Review Items) - Last-Write-Wins theo updated_at
  IF payload ? 'reviewItems' THEN
    FOR item_record IN SELECT * FROM jsonb_array_elements(payload->'reviewItems') LOOP
      INSERT INTO public.review_items (
        user_id, target_id, target_type, lesson,
        incorrect_count, correct_count, last_failed_at,
        due_at, fsrs_card, updated_at
      ) VALUES (
        current_user_id,
        item_record->>'targetId',
        item_record->>'targetType',
        (item_record->>'lesson')::INT,
        COALESCE((item_record->>'incorrectCount')::INT, 0),
        COALESCE((item_record->>'correctCount')::INT, 0),
        (item_record->>'lastFailedAt')::TIMESTAMPTZ,
        (item_record->>'dueAt')::TIMESTAMPTZ,
        item_record->'fsrsCard',
        (item_record->>'updatedAt')::TIMESTAMPTZ
      )
      ON CONFLICT (user_id, target_id) DO UPDATE
      SET
        target_type = EXCLUDED.target_type,
        lesson = EXCLUDED.lesson,
        incorrect_count = EXCLUDED.incorrect_count,
        correct_count = EXCLUDED.correct_count,
        last_failed_at = EXCLUDED.last_failed_at,
        due_at = EXCLUDED.due_at,
        fsrs_card = EXCLUDED.fsrs_card,
        updated_at = EXCLUDED.updated_at
      WHERE review_items.updated_at < EXCLUDED.updated_at;

      IF FOUND THEN
        applied_count := applied_count + 1;
      ELSE
        skipped_count := skipped_count + 1;
      END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'status', 'ok',
    'applied', applied_count,
    'skipped', skipped_count
  );
END;
$$;

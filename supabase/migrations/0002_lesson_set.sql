-- ==============================================================================
-- 0002_lesson_set.sql — Đồng bộ dấu "đã làm" của Bài tập bài N giữa các máy
-- Thêm practice_sessions.lesson_set ({"lesson": 1..25, "part": "vocab"|"grammar"|...}) và cho
-- sync_practice ghi cột này. Chạy lại an toàn: ADD COLUMN IF NOT EXISTS, CREATE OR REPLACE.
-- Hàng đã có trên server (chưa gắn lesson_set) được gắn khi máy đẩy lại cùng id (vd. nhập sao lưu
-- chế độ gộp); hàng đã gắn không bị ghi đè.
-- ==============================================================================

ALTER TABLE public.practice_sessions ADD COLUMN IF NOT EXISTS lesson_set JSONB;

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
      RETURN jsonb_build_object('status', 'ok', 'action', 'wiped_account');
    END IF;
    RETURN jsonb_build_object('status', 'ok', 'action', 'wiped_local_ignored');
  END IF;

  -- Xử lý import chế độ Thay thế (Replace)
  IF kind = 'import' AND (payload->>'replaced')::boolean = true THEN
    DELETE FROM public.review_items WHERE user_id = current_user_id;
    DELETE FROM public.practice_sessions WHERE user_id = current_user_id;
  END IF;

  -- Ghi các phiên luyện tập (Practice Sessions) - Idempotent
  IF payload ? 'session' THEN
    session_record := payload->'session';
    INSERT INTO public.practice_sessions (
      id, user_id, selected_lessons, exercise_types,
      total_questions, correct_count, duration_seconds, created_at, lesson_set
    ) VALUES (
      (session_record->>'id')::UUID,
      current_user_id,
      ARRAY(SELECT jsonb_array_elements_text(session_record->'selectedLessons')::INT),
      ARRAY(SELECT jsonb_array_elements_text(session_record->'exerciseTypes')),
      (session_record->>'totalQuestions')::INT,
      (session_record->>'correctCount')::INT,
      (session_record->>'durationSeconds')::INT,
      (session_record->>'createdAt')::TIMESTAMPTZ,
      NULLIF(session_record->'lessonSet', 'null'::jsonb)
    ) ON CONFLICT (id) DO UPDATE
      SET lesson_set = EXCLUDED.lesson_set
      WHERE practice_sessions.lesson_set IS NULL AND EXCLUDED.lesson_set IS NOT NULL;
  END IF;

  IF payload ? 'sessions' THEN
    FOR session_record IN SELECT * FROM jsonb_array_elements(payload->'sessions') LOOP
      INSERT INTO public.practice_sessions (
        id, user_id, selected_lessons, exercise_types,
        total_questions, correct_count, duration_seconds, created_at, lesson_set
      ) VALUES (
        (session_record->>'id')::UUID,
        current_user_id,
        ARRAY(SELECT jsonb_array_elements_text(session_record->'selectedLessons')::INT),
        ARRAY(SELECT jsonb_array_elements_text(session_record->'exerciseTypes')),
        (session_record->>'totalQuestions')::INT,
        (session_record->>'correctCount')::INT,
        (session_record->>'durationSeconds')::INT,
        (session_record->>'createdAt')::TIMESTAMPTZ,
        NULLIF(session_record->'lessonSet', 'null'::jsonb)
      ) ON CONFLICT (id) DO UPDATE
        SET lesson_set = EXCLUDED.lesson_set
        WHERE practice_sessions.lesson_set IS NULL AND EXCLUDED.lesson_set IS NOT NULL;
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

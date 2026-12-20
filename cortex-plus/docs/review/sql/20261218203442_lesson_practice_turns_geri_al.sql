-- Disable the reader first. Never discard student evidence during a rollback.
-- Export/retain and review any non-empty data before a separately approved removal.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP FUNCTION IF EXISTS public.lesson_practice_turn(jsonb,jsonb);
DO $$
BEGIN
  IF to_regclass('public.lesson_practice_turns') IS NOT NULL THEN
    LOCK TABLE public.lesson_practice_turns IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT FROM public.lesson_practice_turns) THEN
      RAISE EXCEPTION 'lesson_practice_turns_not_empty';
    END IF;
  END IF;
END;
$$;
DROP TABLE IF EXISTS public.lesson_practice_turns;
COMMIT;

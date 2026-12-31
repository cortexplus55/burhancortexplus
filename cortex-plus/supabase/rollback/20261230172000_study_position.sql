-- Old readers ignore the columns. Never drop an existing student's saved work.
BEGIN;
SET LOCAL lock_timeout = '3s';
LOCK TABLE public.board_lessons, public.podcasts IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT FROM public.board_lessons b WHERE to_jsonb(b)->>'study_position' IS NOT NULL)
    OR EXISTS (SELECT FROM public.podcasts p WHERE to_jsonb(p)->>'study_position' IS NOT NULL)
  THEN RAISE EXCEPTION 'study_positions_present'; END IF;
END $$;
ALTER TABLE public.board_lessons DROP COLUMN IF EXISTS study_position;
ALTER TABLE public.podcasts DROP COLUMN IF EXISTS study_position;
COMMIT;

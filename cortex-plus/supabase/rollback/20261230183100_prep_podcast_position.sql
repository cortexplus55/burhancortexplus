-- Empty rehearsal copy only. Keep the column during an application rollback.
BEGIN;
SET LOCAL lock_timeout = '3s';
LOCK TABLE public.exam_prep_podcasts IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT FROM public.exam_prep_podcasts p WHERE to_jsonb(p)->>'study_position' IS NOT NULL)
  THEN RAISE EXCEPTION 'study_positions_present'; END IF;
END $$;
ALTER TABLE public.exam_prep_podcasts DROP COLUMN IF EXISTS study_position;
COMMIT;

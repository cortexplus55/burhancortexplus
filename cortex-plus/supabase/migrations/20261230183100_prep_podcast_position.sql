-- Optional marker, governed by the existing episode owner and deletion policy.
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE public.exam_prep_podcasts ADD COLUMN IF NOT EXISTS study_position jsonb;
COMMIT;

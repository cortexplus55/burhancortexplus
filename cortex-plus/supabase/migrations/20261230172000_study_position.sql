-- Optional per-resource bookmark. Existing rows stay NULL until an explicit save.
-- Same owner, retention, deletion and access policy as the underlying resource.
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE public.board_lessons ADD COLUMN IF NOT EXISTS study_position jsonb;
ALTER TABLE public.podcasts ADD COLUMN IF NOT EXISTS study_position jsonb;
COMMIT;

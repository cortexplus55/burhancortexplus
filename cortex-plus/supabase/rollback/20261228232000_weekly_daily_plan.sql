-- Önce önceki planlayıcı sürümüne dön. Başlanmış işler ve plan geçmişi korunur.
BEGIN;
DROP TRIGGER IF EXISTS invalidate_study_day ON public.exam_preps;
DROP FUNCTION IF EXISTS public.invalidate_study_day();
DROP FUNCTION IF EXISTS public.refresh_study_day(uuid,uuid,uuid,date,jsonb,integer,text,jsonb);
COMMIT;

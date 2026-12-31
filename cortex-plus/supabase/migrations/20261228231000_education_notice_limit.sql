-- K062. Çan ve telefona aynı satırdan gidilir. İkinci bir iş aynı anda
-- ekleme yapsa bile öğrenci başına İstanbul gününde en çok iki eğitim bildirimi.
-- Kod özel P0620 dönüşünü toplu yazımda tek tek ayırır. Önce kod yayınlanır.
CREATE OR REPLACE FUNCTION public.guard_education_notice()
RETURNS trigger LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  local_created timestamp := NEW.created_at AT TIME ZONE 'Europe/Istanbul';
  day_start timestamptz := local_created::date::timestamp AT TIME ZONE 'Europe/Istanbul';
  total integer;
  other integer;
  education text[] := ARRAY['video_ready', 'podcast_ready', 'topic_learned', 'blind_spot_detected', 'study_reminder'];
BEGIN
  IF NOT (NEW.kind = ANY(education)) THEN RETURN NEW; END IF;
  IF local_created::time < time '08:00' OR local_created::time >= time '22:00'
    OR EXISTS (SELECT 1 FROM public.user_notification_preferences p
               WHERE p.user_id = NEW.user_id AND NOT p.in_app_notifications) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0620', MESSAGE = 'education_notice_muted';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text, 62));
  SELECT count(*), count(*) FILTER (WHERE n.kind <> 'study_reminder')
    INTO total, other
    FROM public.in_app_notifications n
   WHERE n.user_id = NEW.user_id AND n.kind = ANY(education)
     AND n.created_at >= day_start AND n.created_at < day_start + interval '24 hours';
  -- local-reminders.ts / push.ts: son 14 günde açılan telefonda bir günlük
  -- çalışma hatırlatmasını cihaz kurar. Bu hakkı ikinci bir olay tüketemez.
  IF total >= 2 OR (NEW.kind <> 'study_reminder' AND other >= 1 AND EXISTS (
    SELECT 1 FROM public.user_push_tokens t WHERE t.user_id = NEW.user_id
      AND t.updated_at >= NEW.created_at - interval '14 days'
  )) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0620', MESSAGE = 'education_notice_limit';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_education_notice() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER guard_education_notice
  BEFORE INSERT ON public.in_app_notifications
  FOR EACH ROW EXECUTE FUNCTION public.guard_education_notice();

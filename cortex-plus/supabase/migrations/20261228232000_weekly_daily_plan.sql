-- K040. Haftalık takvim ile açık günlük plan aynı işlemde değişir. Tarih ve
-- öğrenci sabit tutulur. Önceki çalışma geçmişinden hiçbir satır silinmez.
CREATE OR REPLACE FUNCTION public.invalidate_study_day()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.user_id = OLD.user_id AND NEW.id = OLD.id
      AND NEW.schedule_v2 IS DISTINCT FROM OLD.schedule_v2
      AND (NEW.schedule_v2 ? 'slots' OR OLD.schedule_v2 ? 'slots') THEN
    UPDATE public.adaptive_daily_plans
       SET status = 'superseded', updated_at = now()
     WHERE user_id = NEW.user_id AND exam_prep_id = NEW.id AND status = 'active'
       AND plan_date = (now() AT TIME ZONE 'Europe/Istanbul')::date;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.invalidate_study_day() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER invalidate_study_day
  AFTER UPDATE OF schedule_v2 ON public.exam_preps
  FOR EACH ROW EXECUTE FUNCTION public.invalidate_study_day();

-- Yalnız sunucudaki planlayıcı çağırır. İki telefon aynı anda açılırsa ikinci
-- işlem yenilenmiş planı yeniden üretmez. Tamamlanmış ve başlamış işler korunur.
CREATE OR REPLACE FUNCTION public.refresh_study_day(
  p_user_id uuid, p_prep_id uuid, p_plan_id uuid, p_day date,
  p_slots jsonb, p_version integer, p_objective text, p_items jsonb
) RETURNS boolean LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  previous_status text;
  item jsonb;
  seq integer := 0;
  total integer := 0;
  first_item text;
BEGIN
  PERFORM 1 FROM public.exam_preps
    WHERE id = p_prep_id AND user_id = p_user_id
      AND (schedule_v2->'slots') IS NOT DISTINCT FROM p_slots FOR SHARE;
  IF NOT FOUND OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) > 6 THEN RETURN false; END IF;
  SELECT status INTO previous_status FROM public.adaptive_daily_plans
    WHERE id = p_plan_id AND user_id = p_user_id AND exam_prep_id = p_prep_id AND plan_date = p_day FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF previous_status <> 'superseded' THEN RETURN previous_status = 'active'; END IF;
  UPDATE public.adaptive_daily_plan_items SET status = 'skipped',
      meta = meta || '{"replaced":true}'::jsonb
    WHERE daily_plan_id = p_plan_id AND user_id = p_user_id AND status = 'pending';
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF EXISTS (SELECT 1 FROM public.adaptive_daily_plan_items i
      WHERE i.daily_plan_id = p_plan_id AND i.user_id = p_user_id
        AND i.status IN ('done','active','skipped') AND NOT (i.meta ? 'replaced')
        AND i.kind = item->>'kind' AND i.topic_key IS NOT DISTINCT FROM item->>'topicKey') THEN CONTINUE; END IF;
    INSERT INTO public.adaptive_daily_plan_items
      (daily_plan_id,user_id,sort_order,kind,title,minutes,topic_id,topic_key,status,reason_code,href)
      VALUES (p_plan_id,p_user_id,seq,item->>'kind',item->>'title',(item->>'minutes')::integer,
        (item->>'topicId')::uuid,item->>'topicKey','pending',item->>'reasonCode',item->>'href');
    first_item := coalesce(first_item, item->>'title');
    total := total + (item->>'minutes')::integer;
    seq := seq + 1;
  END LOOP;
  UPDATE public.adaptive_daily_plans SET status = 'active', updated_at = now(),
      master_plan_version = p_version, estimated_minutes = total,
      objective = CASE WHEN jsonb_array_length(p_items) = seq THEN p_objective
        ELSE coalesce(first_item,'Bugün için yeni bir adım yok.') END
    WHERE id = p_plan_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.refresh_study_day(uuid,uuid,uuid,date,jsonb,integer,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_study_day(uuid,uuid,uuid,date,jsonb,integer,text,jsonb) TO service_role;

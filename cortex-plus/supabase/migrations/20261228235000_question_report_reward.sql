-- K044. Bildirim ödülü, eski bildirimin ücreti için bir iade değildir.
-- Yeni sunucu geçerli kararı kaydederken reward_day'e kararın İstanbul gününü yazar.
-- Böylece yarın tekrar denemek bugünün günlük sınırını aşamaz. Eski, ödenmemiş
-- bildirimlerin günü boş olduğu için geçmiş kayıtlar kendiliğinden hak kazanmaz.
CREATE OR REPLACE FUNCTION public.settle_question_report_reward(
  p_report uuid, p_user_id uuid, p_credits integer, p_stars integer, p_cap integer
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  r public.question_reports%ROWTYPE;
  v_count integer;
BEGIN
  IF p_user_id IS NULL OR coalesce(p_credits, 0) <= 0 OR coalesce(p_stars, 0) <= 0
     OR coalesce(p_cap, 0) <= 0 THEN
    RAISE EXCEPTION 'invalid_question_report_reward';
  END IF;

  -- Eski sunucunun claim_question_report_reward işlemiyle de aynı kullanıcı kilidi.
  PERFORM pg_advisory_xact_lock(hashtext('question_report_reward:' || p_user_id::text));
  SELECT * INTO r FROM public.question_reports
    WHERE id = p_report AND user_id = p_user_id AND source IN ('node', 'mock')
      AND verdict = 'valid' AND resolved_at IS NOT NULL AND reward_day IS NOT NULL
    FOR UPDATE;
  IF NOT FOUND THEN RETURN 'ineligible'; END IF;
  IF r.rewarded THEN RETURN 'already'; END IF;
  SELECT count(*) INTO v_count FROM public.question_reports
    WHERE user_id = p_user_id AND rewarded AND reward_day = r.reward_day;
  IF v_count >= p_cap THEN RETURN 'capped'; END IF;

  -- Her iki işlev de hata fırlatmadan başarısızlık bildirebilir. İkinci yazım
  -- gerçekleşmezse ilkini de geri al. İki anahtar eski ödemelerle aynıdır.
  IF public.credit_gift(p_user_id, p_credits, 'question-report:' || r.id::text,
       jsonb_build_object('reason', 'question_report', 'report_id', r.id, 'source', r.source)) IS NOT TRUE THEN
    RAISE EXCEPTION 'question_report_credit_unconfirmed';
  END IF;
  IF coalesce(public.award_stars(p_user_id, 'prep', 'report:' || r.id::text, p_stars), 0) < p_stars THEN
    RAISE EXCEPTION 'question_report_stars_unconfirmed';
  END IF;
  UPDATE public.question_reports SET rewarded = true WHERE id = r.id AND user_id = p_user_id AND NOT rewarded;
  IF NOT FOUND THEN RAISE EXCEPTION 'question_report_reward_not_saved'; END IF;
  RETURN 'awarded';
END;
$$;

REVOKE ALL ON FUNCTION public.settle_question_report_reward(uuid, uuid, integer, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_question_report_reward(uuid, uuid, integer, integer, integer)
  TO service_role;

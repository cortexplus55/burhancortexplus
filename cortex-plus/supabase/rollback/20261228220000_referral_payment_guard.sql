-- Önce referral_v2 bayrağını kapat. Geçmiş ödül, ödeme ve cihaz kayıtlarına dokunma.
begin;
-- Bekleyen siparişler ve geçmiş ödüller korunur.
DROP TRIGGER IF EXISTS queue_referral_payment ON public.payment_webhook_events;
DROP FUNCTION IF EXISTS public.queue_referral_payment();
DROP FUNCTION IF EXISTS public.resume_referral_v2_order(text,integer,integer);
DROP FUNCTION IF EXISTS public.resume_referral_v2_payment(uuid,integer,integer);
CREATE OR REPLACE FUNCTION public.grant_referral_v2_payment(p_invitee uuid, p_order text, p_amount integer, p_monthly_cap integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_inviter uuid := public.referral_v2_inviter(p_invitee);
  v_amount integer := LEAST(GREATEST(COALESCE(p_amount, 0), 0), 1000);
  v_month_start timestamptz := date_trunc('month', now() AT TIME ZONE 'Europe/Istanbul') AT TIME ZONE 'Europe/Istanbul';
BEGIN
  IF v_inviter IS NULL OR COALESCE(p_order, '') = '' THEN RETURN jsonb_build_object('status', 'not_eligible'); END IF;
  PERFORM 1 FROM public.credit_wallets WHERE user_id = v_inviter FOR UPDATE;
  PERFORM pg_advisory_xact_lock(hashtext('referral_v2_payment:' || v_inviter::text));
  IF EXISTS (SELECT 1 FROM public.referral_rewards_v2 WHERE invitee_id = p_invitee AND kind = 'payment') THEN
    RETURN jsonb_build_object('status', 'already');
  END IF;
  IF (SELECT count(*) FROM public.referral_rewards_v2
       WHERE inviter_id = v_inviter AND kind = 'payment' AND status = 'granted' AND created_at >= v_month_start)
     >= GREATEST(COALESCE(p_monthly_cap, 0), 0) THEN
    RETURN jsonb_build_object('status', 'monthly_cap');
  END IF;
  INSERT INTO public.referral_rewards_v2 (invitee_id, kind, inviter_id, amount, order_id)
  VALUES (p_invitee, 'payment', v_inviter, v_amount, p_order);
  PERFORM public.credit_gift(v_inviter, v_amount, 'referral-v2-paid:' || p_invitee::text,
    jsonb_build_object('reason', 'referral_v2_payment', 'invitee', p_invitee, 'order', p_order));
  RETURN jsonb_build_object('status', 'granted', 'inviter', v_inviter, 'amount', v_amount);
END;
$$;

REVOKE ALL ON FUNCTION public.grant_referral_v2_payment(uuid, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_referral_v2_payment(uuid, text, integer, integer) TO service_role;
DROP FUNCTION IF EXISTS public.referral_payment_enabled(uuid);
commit;

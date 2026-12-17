-- K3 (17 Aralık 2026): davet ödülü v2. Yalnız ekler (bir tablo, üç işlev); bayrak referral_v2 kapalıyken hiç çağrılmaz.
-- 1) Davetli hesabını doğrulayıp ilk dersini bitirince iki tarafa 15 Ek Kredi (çift başına bir kez).
-- 2) Davetli ilk kez ücretli paket alınca davet edene bir kez 300 Ek Kredi; davet eden ayda (İstanbul) en çok 10.
-- 3) O ödeme iade edilirse 300 geri alınır (harcanmışsa kalanı alınır, bakiye eksiye düşmez).
-- v1 (25 + 25) hediyesi verilmiş çifte v2 ders ödülü verilmez; eski hediyelere dokunulmaz.

CREATE TABLE IF NOT EXISTS public.referral_rewards_v2 (
  invitee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('lesson', 'payment')),
  inviter_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  amount integer NOT NULL,
  order_id text,
  status text NOT NULL DEFAULT 'granted' CHECK (status IN ('granted', 'reverted')),
  reverted_amount integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (invitee_id, kind)
);
ALTER TABLE public.referral_rewards_v2 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.referral_rewards_v2 FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS referral_rewards_v2_inviter_idx ON public.referral_rewards_v2 (inviter_id, kind, created_at);

-- Ortak ön kontrol: davet eden var, kendisi değil, davetli doğrulanmış, aynı posta kutusu değil.
CREATE OR REPLACE FUNCTION public.referral_v2_inviter(p_invitee uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_inviter uuid;
  v_email text;
  v_inviter_email text;
  v_verified boolean;
BEGIN
  SELECT referred_by INTO v_inviter FROM public.profiles WHERE id = p_invitee;
  IF v_inviter IS NULL OR v_inviter = p_invitee THEN RETURN NULL; END IF;
  BEGIN
    v_verified := public.account_verified(p_invitee);
  EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
  END;
  IF NOT COALESCE(v_verified, false) THEN RETURN NULL; END IF;
  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = p_invitee;
  SELECT u.email INTO v_inviter_email FROM auth.users u WHERE u.id = v_inviter;
  IF v_email IS NOT NULL AND v_inviter_email IS NOT NULL
     AND public.normalize_email(v_email) = public.normalize_email(v_inviter_email) THEN
    RETURN NULL;
  END IF;
  RETURN v_inviter;
END;
$$;

CREATE OR REPLACE FUNCTION public.grant_referral_v2_lesson(p_invitee uuid, p_amount integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_inviter uuid := public.referral_v2_inviter(p_invitee);
  v_amount integer := LEAST(GREATEST(COALESCE(p_amount, 0), 0), 100);
BEGIN
  IF v_inviter IS NULL THEN RETURN jsonb_build_object('status', 'not_eligible'); END IF;
  PERFORM 1 FROM public.credit_wallets WHERE user_id IN (p_invitee, v_inviter) ORDER BY user_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.referral_rewards_v2 WHERE invitee_id = p_invitee AND kind = 'lesson') THEN
    RETURN jsonb_build_object('status', 'already');
  END IF;
  IF EXISTS (SELECT 1 FROM public.credit_ledger WHERE user_id = p_invitee AND idempotency_key = 'referral-gift:' || p_invitee::text) THEN
    RETURN jsonb_build_object('status', 'v1_given');
  END IF;
  INSERT INTO public.referral_rewards_v2 (invitee_id, kind, inviter_id, amount) VALUES (p_invitee, 'lesson', v_inviter, v_amount);
  PERFORM public.credit_gift(p_invitee, v_amount, 'referral-v2-lesson:' || p_invitee::text,
    jsonb_build_object('reason', 'referral_v2', 'side', 'invitee', 'inviter', v_inviter));
  PERFORM public.credit_gift(v_inviter, v_amount, 'referral-v2-lesson-inviter:' || p_invitee::text,
    jsonb_build_object('reason', 'referral_v2', 'side', 'inviter', 'invitee', p_invitee));
  RETURN jsonb_build_object('status', 'granted', 'inviter', v_inviter, 'amount', v_amount);
END;
$$;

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

CREATE OR REPLACE FUNCTION public.revert_referral_v2_payment(p_order text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  r public.referral_rewards_v2%ROWTYPE;
  w public.credit_wallets%ROWTYPE;
  v_take integer;
BEGIN
  SELECT * INTO r FROM public.referral_rewards_v2 WHERE kind = 'payment' AND order_id = p_order FOR UPDATE;
  IF NOT FOUND OR r.status <> 'granted' OR r.inviter_id IS NULL THEN RETURN jsonb_build_object('status', 'none'); END IF;
  SELECT * INTO w FROM public.credit_wallets WHERE user_id = r.inviter_id FOR UPDATE;
  v_take := LEAST(r.amount, GREATEST(COALESCE(w.bonus_topup_credits, 0), 0));
  UPDATE public.credit_wallets SET bonus_topup_credits = bonus_topup_credits - v_take, updated_at = now()
   WHERE user_id = r.inviter_id;
  INSERT INTO public.credit_ledger (user_id, delta, balance_before, balance_after, entry_type, idempotency_key, amount, metadata)
  VALUES (r.inviter_id, -v_take, w.period_credits + w.bonus_topup_credits, w.period_credits + w.bonus_topup_credits - v_take,
    'debit', 'referral-v2-paid-revert:' || r.invitee_id::text, v_take,
    jsonb_build_object('reason', 'referral_v2_refund', 'order', p_order, 'unrecovered', r.amount - v_take));
  UPDATE public.referral_rewards_v2 SET status = 'reverted', reverted_amount = v_take WHERE invitee_id = r.invitee_id AND kind = 'payment';
  RETURN jsonb_build_object('status', 'reverted', 'taken', v_take, 'unrecovered', r.amount - v_take);
END;
$$;

REVOKE ALL ON FUNCTION public.referral_v2_inviter(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grant_referral_v2_lesson(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grant_referral_v2_payment(uuid, text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revert_referral_v2_payment(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.referral_v2_inviter(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.grant_referral_v2_lesson(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.grant_referral_v2_payment(uuid, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.revert_referral_v2_payment(text) TO service_role;

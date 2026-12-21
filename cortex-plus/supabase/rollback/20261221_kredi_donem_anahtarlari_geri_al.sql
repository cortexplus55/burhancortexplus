-- 20261221143000_kredi_donem_anahtarlari öncesi iki işlevi ve yetkilerini geri yükler.
-- Geçmiş defter satırları ve bakiyeler korunur. Eski işlevler hesaplar arası çakışmaya açıktır.
-- Geri almadan önce free_daily_credits bayrağını kapatın. Eski işlev yeni günlük anahtarı
-- tanımaz. Aynı gün açılırsa mükerrer günlük kredi verebilir.
begin;

CREATE OR REPLACE FUNCTION public.credit_expire_period(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  w public.credit_wallets%ROWTYPE;
BEGIN
  SELECT * INTO w FROM public.credit_wallets WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND OR w.period_expires_at IS NULL OR w.period_expires_at > now() OR w.period_credits = 0 THEN
    RETURN;
  END IF;
  UPDATE public.credit_wallets SET period_credits = 0, updated_at = now() WHERE user_id = p_user_id;
  INSERT INTO public.credit_ledger (
    user_id, delta, balance_before, balance_after, entry_type, idempotency_key, amount,
    deducted_from_period, metadata
  ) VALUES (
    p_user_id, -w.period_credits, w.period_credits + w.bonus_topup_credits, w.bonus_topup_credits, 'period_expire',
    'period_expire:' || to_char(w.period_expires_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISSUS'), w.period_credits,
    w.period_credits, jsonb_build_object('period_expires_at', w.period_expires_at)
  )
  ON CONFLICT (user_id, idempotency_key) DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.credit_expire_period(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_expire_period(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.grant_free_daily_credits(
  p_user_id uuid,
  p_day text,
  p_amount integer,
  p_expires_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  w public.credit_wallets%ROWTYPE;
  v_key text := 'free_daily:' || COALESCE(p_day, '');
  v_amount integer := LEAST(GREATEST(COALESCE(p_amount, 0), 0), 20);
  v_last_source text;
  v_total integer;
BEGIN
  IF p_user_id IS NULL OR COALESCE(p_day, '') !~ '^\d{4}-\d{2}-\d{2}$' OR p_expires_at IS NULL OR p_expires_at <= now() THEN
    RAISE EXCEPTION 'invalid_credit_request';
  END IF;
  INSERT INTO public.credit_wallets (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO w FROM public.credit_wallets WHERE user_id = p_user_id FOR UPDATE;

  IF EXISTS (SELECT 1 FROM public.credit_ledger WHERE user_id = p_user_id AND idempotency_key = v_key) THEN
    RETURN jsonb_build_object('ok', true, 'granted', 0, 'reason', 'already');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.subscriptions s
    WHERE s.user_id = p_user_id AND s.status = 'active'
      AND (s.current_period_end IS NULL OR s.current_period_end > now())
  ) THEN
    RETURN jsonb_build_object('ok', true, 'granted', 0, 'reason', 'subscriber');
  END IF;

  IF w.period_credits > 0 AND w.period_expires_at IS NOT NULL AND w.period_expires_at > now() THEN
    SELECT l.metadata->>'source' INTO v_last_source FROM public.credit_ledger l
    WHERE l.user_id = p_user_id AND l.entry_type = 'period_grant'
    ORDER BY l.created_at DESC LIMIT 1;
    IF COALESCE(v_last_source, '') <> 'free_daily' THEN
      RETURN jsonb_build_object('ok', true, 'granted', 0, 'reason', 'package_period');
    END IF;
  END IF;

  v_total := w.period_credits + w.bonus_topup_credits;
  UPDATE public.credit_wallets
     SET period_credits = v_amount,
         period_credits_total = v_amount,
         period_expires_at = p_expires_at,
         updated_at = now()
   WHERE user_id = p_user_id;

  INSERT INTO public.credit_ledger (
    user_id, delta, balance_before, balance_after, entry_type, idempotency_key, amount, metadata
  ) VALUES (
    p_user_id, v_amount - w.period_credits, v_total, w.bonus_topup_credits + v_amount, 'period_grant', v_key, v_amount,
    jsonb_build_object('source', 'free_daily', 'day', p_day, 'expires_at', p_expires_at, 'replaced', w.period_credits)
  );

  RETURN jsonb_build_object('ok', true, 'granted', v_amount, 'period_expires_at', p_expires_at);
END;
$$;

REVOKE ALL ON FUNCTION public.grant_free_daily_credits(uuid, text, integer, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_free_daily_credits(uuid, text, integer, timestamptz) TO service_role;

commit;

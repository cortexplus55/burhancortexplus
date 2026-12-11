-- Mağaza aboneliğinin ücretsiz denemesi (11 Aralık 2026, L-2).
--
-- RevenueCat'in `INITIAL_PURCHASE` + `period_type = TRIAL` bildirimi bir ödeme DEĞİLDİR (bugüne kadar tam fiyatlı ödeme
-- satırı açıp planın bütün Paket Kredisini yazıyordu). Bu işlev ödeme satırı açmaz: aboneliği deneme olarak açar
-- (`trial_until = current_period_end = bitiş`) ve deneme süresiyle orantılı Paket Kredisi yazar. Sayılar koddan gelir
-- (`STORE_TRIAL_DAYS`, `storeTrialCredits`; `src/lib/credits/config.ts`).
--
--  - Aynı mağaza işlemi bir kez: `store_trials.order_id` ('RC' + işlem kimliği, `storeOrderId`).
--  - Deneme kredisi hesap başına bir kez: `credit_ledger` anahtarı `store-trial:<hesap>` (`grant_period_credits` aynı
--    anahtarı ikinci kez yazmaz).
--  - Ücretli Plus/Sigma'sı süren hesabın dönemi ezilmez ve deneme kredisi yazılmaz (deneme bitip ücretli döneme
--    geçilince `finalize_paytr_payment` dönemi uzatır ve planın Paket Kredisini yazar).
--  - Denemeden ücretliye geçiş ve denemede iptal (kokpit sayımı) `converted_at` / `cancelled_at` sütunlarına koddan yazılır.
--
-- Yalnız ekler. Kod onsuz düşmez: mağaza satışı kapalıyken (`STORE_BILLING_LIVE`, `MOBILE_STORE_BILLING`) deneme bildirimi
-- gelmez; işlev yoksa bildirim ucu 500 döner ve RevenueCat bildirimi sonra yeniden gönderir. Mağaza satışı açılmadan ÖNCE
-- uygulanmalı. Bütün nesneler yalnız service_role; tarayıcının izni yok. Hesap silinince satırlar da gider.

CREATE TABLE IF NOT EXISTS public.store_trials (
  order_id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  original_transaction_id text,
  plan_slug text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz NOT NULL,
  credited boolean NOT NULL DEFAULT false,
  subscription_applied boolean NOT NULL DEFAULT false,
  converted_at timestamptz,
  cancelled_at timestamptz
);

CREATE INDEX IF NOT EXISTS store_trials_user_idx ON public.store_trials (user_id);
CREATE INDEX IF NOT EXISTS store_trials_original_idx ON public.store_trials (original_transaction_id);
CREATE INDEX IF NOT EXISTS store_trials_ends_idx ON public.store_trials (ends_at);

ALTER TABLE public.store_trials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_trials FROM anon, authenticated;
GRANT ALL ON public.store_trials TO service_role;

CREATE OR REPLACE FUNCTION public.start_store_trial(
  p_user_id uuid,
  p_order_id text,
  p_original_transaction_id text,
  p_plan_slug text,
  p_ends_at timestamptz,
  p_credits integer,
  p_days integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_plan_id uuid;
  v_sub_id uuid;
  v_paid boolean;
  v_grant jsonb;
  v_credited boolean := false;
  v_credits integer := GREATEST(COALESCE(p_credits, 0), 0);
BEGIN
  IF p_user_id IS NULL OR COALESCE(btrim(p_order_id), '') = '' OR COALESCE(btrim(p_plan_slug), '') = ''
     OR p_ends_at IS NULL OR p_ends_at <= now() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_request');
  END IF;

  -- Aynı hesabın iki deneme bildirimi aynı anda gelirse sırayla işlenir.
  PERFORM pg_advisory_xact_lock(hashtext('store_trial:' || p_user_id::text));

  IF EXISTS (SELECT 1 FROM public.store_trials WHERE order_id = p_order_id) THEN
    RETURN jsonb_build_object('ok', true, 'already_processed', true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unknown_user');
  END IF;

  SELECT id INTO v_plan_id FROM public.plans WHERE slug = p_plan_slug LIMIT 1;
  IF v_plan_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'plan_missing');
  END IF;

  -- Ücretli dönemi süren hesap: deneme dönemi ezmez (deneme sayılan satır `trial_until = current_period_end`).
  SELECT EXISTS (
    SELECT 1
      FROM public.subscriptions s
      JOIN public.plans pl ON pl.id = s.plan_id
     WHERE s.user_id = p_user_id
       AND s.status = 'active'
       AND pl.is_premium
       AND (s.current_period_end IS NULL OR s.current_period_end > now())
       AND (s.trial_until IS NULL OR s.trial_until IS DISTINCT FROM s.current_period_end)
  ) INTO v_paid;

  IF NOT v_paid THEN
    -- Kullanıcı başına tek etkin abonelik: önce etkin, yoksa en son satır güncellenir (kod denemesiyle aynı yol).
    SELECT id INTO v_sub_id
      FROM public.subscriptions
     WHERE user_id = p_user_id
     ORDER BY (status = 'active') DESC, updated_at DESC
     LIMIT 1
     FOR UPDATE;

    IF v_sub_id IS NOT NULL THEN
      UPDATE public.subscriptions
         SET plan_id = v_plan_id,
             status = 'active',
             current_period_start = now(),
             current_period_end = p_ends_at,
             billing_period = 'monthly',
             cancel_at_period_end = false,
             renewal_reminder_sent_at = NULL,
             expired_notified_at = NULL,
             trial_until = p_ends_at,
             updated_at = now()
       WHERE id = v_sub_id;
    ELSE
      INSERT INTO public.subscriptions (
        user_id, plan_id, status, current_period_start, current_period_end,
        billing_period, cancel_at_period_end, trial_until
      ) VALUES (
        p_user_id, v_plan_id, 'active', now(), p_ends_at, 'monthly', false, p_ends_at
      );
    END IF;

    IF v_credits > 0 THEN
      v_grant := public.grant_period_credits(
        p_user_id, v_credits, p_ends_at, 'store-trial:' || p_user_id::text,
        jsonb_build_object('reason', 'store_trial', 'order', p_order_id, 'days', p_days, 'plan', p_plan_slug)
      );
      v_credited := NOT COALESCE((v_grant ->> 'already_processed')::boolean, false);
    END IF;

    INSERT INTO public.notifications (user_id, title, body)
    VALUES (
      p_user_id,
      'Plus denemen başladı',
      COALESCE(p_days, 0) || ' gün Plus senin: '
        || to_char(p_ends_at AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI')
        || ' tarihine kadar. Deneme bitmeden en az 24 saat önce mağazadan iptal edersen ücret alınmaz.'
    );
  END IF;

  INSERT INTO public.store_trials (
    order_id, user_id, original_transaction_id, plan_slug, ends_at, credited, subscription_applied
  ) VALUES (
    p_order_id, p_user_id, NULLIF(btrim(COALESCE(p_original_transaction_id, '')), ''), p_plan_slug, p_ends_at,
    v_credited, NOT v_paid
  );

  RETURN jsonb_build_object(
    'ok', true,
    'already_processed', false,
    'credited', v_credited,
    'subscription', CASE WHEN v_paid THEN 'kept' ELSE 'trial' END,
    'ends_at', p_ends_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.start_store_trial(uuid, text, text, text, timestamptz, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_store_trial(uuid, text, text, text, timestamptz, integer, integer) TO service_role;

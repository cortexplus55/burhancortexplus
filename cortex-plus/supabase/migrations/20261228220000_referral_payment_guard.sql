-- K065. Yalnız davet ödülünü etkiler. Ödül bayrağı, tutarlar ve aylık üst sınır korunur.
-- Hata veya eksik kanıtta alışveriş ve öğrencinin kendi kredisi etkilenmez.
begin;
-- Ödeme dersten önce doğrulanmışsa yalnız bu bayrak açıkken işlenen geçerli
-- siparişleri beklet. Bayrak kapalıyken yapılan alımlara sonradan ödül yazma.
CREATE TABLE IF NOT EXISTS public.pending_referral_payments (
  order_id text PRIMARY KEY REFERENCES public.payments(merchant_oid) ON DELETE CASCADE,
  invitee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pending_referral_payments_user ON public.pending_referral_payments(invitee_id);
ALTER TABLE public.pending_referral_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pending_referral_payments FROM PUBLIC, anon, authenticated, service_role;

-- Uygulamadaki global / pilot kararı hem teslim anında hem de yeniden denemede
-- geçerli olmalı. Kapalıyken yapılan satış sonradan ödüle dönüştürülemez.
CREATE OR REPLACE FUNCTION public.referral_payment_enabled(p_invitee uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.feature_flags f WHERE f.key = 'referral_v2'
      AND (f.enabled OR (jsonb_typeof(f.metadata->'pilot_user_ids') = 'array'
        AND (f.metadata->'pilot_user_ids') ? p_invitee::text))
  );
$$;
REVOKE ALL ON FUNCTION public.referral_payment_enabled(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- İşlenmiş başarılı fiş ve bekleyen ödül aynı işlemde kalır. Sağlayıcı
-- yanıtı kaybolursa uygulama yalnız bu siparişin ödülünü yeniden deneyebilir.
-- Burada cüzdana dokunma. Ödül kuyruğundaki hata asıl satışı geri alamaz.
CREATE OR REPLACE FUNCTION public.queue_referral_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.merchant_oid LIKE 'RC%' THEN
    IF NEW.raw_payload->>'provider' IS DISTINCT FROM 'revenuecat'
      OR NEW.raw_payload->>'environment' IS DISTINCT FROM 'PRODUCTION' THEN RETURN NEW; END IF;
  ELSIF NEW.merchant_oid !~ '^cp[0-9a-f]{28}$'
    OR NEW.raw_payload->>'merchant_oid' IS DISTINCT FROM NEW.merchant_oid
    OR NEW.raw_payload->>'status' IS DISTINCT FROM 'success'
    OR coalesce(NEW.raw_payload->>'test_mode','0') <> '0' THEN RETURN NEW;
  END IF;
  INSERT INTO public.pending_referral_payments(order_id,invitee_id,inviter_id)
  SELECT p.merchant_oid, u.id, u.referred_by
    FROM public.payments p JOIN public.plans product ON product.id = p.plan_id
    JOIN public.profiles u ON u.id = coalesce(p.beneficiary_user_id,p.user_id)
   WHERE p.merchant_oid = NEW.merchant_oid AND p.status = 'paid' AND p.amount_try > 0
     AND (product.is_premium OR lower(product.tier) IN ('plus','sigma'))
     AND u.referred_by <> p.user_id AND u.referred_by <> u.id
     AND public.referral_payment_enabled(u.id)
     AND NOT EXISTS (SELECT 1 FROM public.referral_rewards_v2 WHERE invitee_id = u.id AND kind = 'payment')
  ON CONFLICT DO NOTHING;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'referral_payment_queue_failed (%)', SQLSTATE;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_referral_payment() FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE TRIGGER queue_referral_payment
  AFTER UPDATE OF processed_at ON public.payment_webhook_events
  FOR EACH ROW WHEN (OLD.processed_at IS NULL AND NEW.processed_at IS NOT NULL AND NEW.status = 'success')
  EXECUTE FUNCTION public.queue_referral_payment();

CREATE OR REPLACE FUNCTION public.grant_referral_v2_payment(p_invitee uuid, p_order text, p_amount integer, p_monthly_cap integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_inviter uuid := public.referral_v2_inviter(p_invitee);
  v_amount integer := LEAST(GREATEST(COALESCE(p_amount, 0), 0), 1000);
  v_month_start timestamptz := date_trunc('month', now() AT TIME ZONE 'Europe/Istanbul') AT TIME ZONE 'Europe/Istanbul';
BEGIN
  IF NOT public.referral_payment_enabled(p_invitee) THEN RETURN jsonb_build_object('status', 'flag_off'); END IF;
  IF v_inviter IS NULL OR COALESCE(p_order, '') = '' THEN RETURN jsonb_build_object('status', 'not_eligible'); END IF;
  PERFORM pg_advisory_xact_lock(hashtext('referral_check:' || p_invitee::text));
  IF EXISTS (SELECT 1 FROM public.referral_rewards_v2 WHERE invitee_id = p_invitee AND kind = 'payment') THEN
    RETURN jsonb_build_object('status', 'already');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_invitee AND coalesce(raw_app_meta_data->>'reward_hold','') = '') THEN
    RETURN jsonb_build_object('status', 'held');
  END IF;
  -- Aynı öğrenciye ait kesinleşmiş bir paket olmalı. Ödeme iadesiyle yarışta
  -- bu satır önce kilitlenir. Ek kredi, davet edenin ödemesi ve iade ödül vermez.
  PERFORM 1 FROM public.payments p JOIN public.plans product ON product.id = p.plan_id
    WHERE p.merchant_oid = p_order AND p.status = 'paid' AND p.amount_try > 0
      AND coalesce(p.beneficiary_user_id, p.user_id) = p_invitee AND p.user_id <> v_inviter
      AND (product.is_premium OR lower(product.tier) IN ('plus','sigma'))
      AND NOT EXISTS (SELECT 1 FROM public.refunds r WHERE r.payment_id = p.id)
    FOR UPDATE OF p;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'not_eligible'); END IF;

  IF EXISTS (
    SELECT 1 FROM public.device_rewards d
    JOIN public.device_rewards other ON other.device_hash = d.device_hash
    WHERE d.user_id = p_invitee AND d.kind = 'referral' AND other.user_id = v_inviter
  ) THEN RETURN jsonb_build_object('status', 'same_device'); END IF;

  -- K065. Bildirim sağlayıcının sunucusundan gelir. Cihaz kanıtı, öğrencinin
  -- ilk dersinde doğrulanan ve saklama süresi dolmamış davet kaydıdır.
  IF NOT EXISTS (
    SELECT 1 FROM public.referral_rewards_v2 lesson
    JOIN public.device_rewards d ON d.user_id = lesson.invitee_id AND d.kind = 'referral'
      AND d.created_at <= lesson.created_at
    WHERE lesson.invitee_id = p_invitee AND lesson.inviter_id = v_inviter
      AND lesson.kind = 'lesson' AND lesson.status = 'granted'
  ) THEN
    INSERT INTO public.pending_referral_payments(order_id,invitee_id,inviter_id)
      VALUES (p_order,p_invitee,v_inviter) ON CONFLICT DO NOTHING;
    RETURN jsonb_build_object('status', 'unverified_device');
  END IF;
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
  IF public.credit_gift(v_inviter, v_amount, 'referral-v2-paid:' || p_invitee::text,
    jsonb_build_object('reason', 'referral_v2_payment', 'invitee', p_invitee, 'order', p_order)) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'referral_payment_not_granted';
  END IF;
  DELETE FROM public.pending_referral_payments WHERE invitee_id = p_invitee;
  RETURN jsonb_build_object('status', 'granted', 'inviter', v_inviter, 'amount', v_amount);
END;
$$;

REVOKE ALL ON FUNCTION public.grant_referral_v2_payment(uuid, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_referral_v2_payment(uuid, text, integer, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.resume_referral_v2_payment(p_invitee uuid, p_amount integer, p_monthly_cap integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_order text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('referral_check:' || p_invitee::text));
  SELECT q.order_id INTO v_order
    FROM public.pending_referral_payments q
    JOIN public.payments p ON p.merchant_oid = q.order_id
    JOIN public.profiles u ON u.id = q.invitee_id AND u.referred_by = q.inviter_id
   WHERE q.invitee_id = p_invitee AND p.status = 'paid'
     AND NOT EXISTS (SELECT 1 FROM public.refunds r WHERE r.payment_id = p.id)
   ORDER BY q.created_at, q.order_id LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'none'); END IF;
  RETURN public.grant_referral_v2_payment(p_invitee,v_order,p_amount,p_monthly_cap);
END;
$$;
REVOKE ALL ON FUNCTION public.resume_referral_v2_payment(uuid,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resume_referral_v2_payment(uuid,integer,integer) TO service_role;
-- Tekrar gelen bildirim, hesabı veya davet edeni yeniden seçemez. Bekleme
-- kaydı yoksa eski, kapalı bayraklı ya da test işlemi için yeni ödül açılmaz.
CREATE OR REPLACE FUNCTION public.resume_referral_v2_order(p_order text, p_amount integer, p_monthly_cap integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_invitee uuid;
BEGIN
  SELECT q.invitee_id INTO v_invitee FROM public.pending_referral_payments q
    JOIN public.profiles u ON u.id = q.invitee_id AND u.referred_by = q.inviter_id
   WHERE q.order_id = p_order;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'none'); END IF;
  RETURN public.grant_referral_v2_payment(v_invitee,p_order,p_amount,p_monthly_cap);
END;
$$;
REVOKE ALL ON FUNCTION public.resume_referral_v2_order(text,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resume_referral_v2_order(text,integer,integer) TO service_role;
commit;

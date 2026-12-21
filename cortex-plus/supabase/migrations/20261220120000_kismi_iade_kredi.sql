-- Kısmi iadelerin kredi payını toplam tutardan hesaplar. Yalnız işlevi ve yetkilerini yeniler.
-- Siparişin teslim edildiği dönem kanıtlanamadığında para iadesi kaydedilir, diğer dönemler korunur.
-- Geçmiş kayıtlar değişmez. Geri alma dosyası supabase/rollback/20261220_kismi_iade_kredi_geri_al.sql.
begin;

CREATE OR REPLACE FUNCTION public.apply_payment_refund(
  p_payment_id uuid,
  p_refund_kurus integer,
  p_provider_ref text,
  p_source text,
  p_actor_id uuid DEFAULT NULL,
  p_note text DEFAULT NULL,
  p_pending_refund_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $BODY$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_wallet public.credit_wallets%ROWTYPE;
  v_beneficiary uuid;
  v_merchant_oid text;
  v_purchased integer := 0;
  v_already_refunded integer := 0;
  v_already_reversed integer := 0;
  v_already_unrecovered integer;
  v_refund_kurus integer;
  v_is_full boolean := false;
  v_is_subscription boolean := false;
  v_touch_subscription boolean := true;
  v_to_reverse integer := 0;
  v_reversed integer := 0;
  v_unrecovered integer := 0;
  v_period_days integer := 30;
  v_cancel_sub boolean := false;
  v_shrink_end timestamptz := NULL;
  v_new_end timestamptz;
  v_sub_id uuid;
  v_sub_end timestamptz;
  v_reason jsonb;
  v_refund_id uuid;
  v_existing_ledger integer;
  v_idempotency_key text;
  v_plan_name text;
  v_grant_type text;
  v_grant_meta jsonb;
  v_grant_created timestamptz;
  v_grant_end timestamptz;
  v_pool_available integer := 0;
  v_total_before integer := 0;
BEGIN
  -- Eski göçü veriye dokunmadan ayırmak için mevcut boş denetim çağrısı.
  IF p_source = 'schema_probe' AND p_payment_id IS NULL AND p_refund_kurus IS NULL AND p_provider_ref IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'missing_args', 'period_guard', true);
  END IF;
  IF p_payment_id IS NULL OR p_provider_ref IS NULL OR length(trim(p_provider_ref)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'missing_args');
  END IF;
  IF p_refund_kurus IS NULL OR p_refund_kurus <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_amount');
  END IF;

  -- Onay işleviyle aynı kilit sırası. Onay sürüyorsa önce onun son durumunu oku.
  SELECT merchant_oid INTO v_merchant_oid FROM public.payments WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'payment_not_found');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(v_merchant_oid));
  SELECT * INTO v_payment FROM public.payments
   WHERE id = p_payment_id AND merchant_oid = v_merchant_oid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'payment_not_found');
  END IF;
  IF v_payment.status IS NULL OR v_payment.status NOT IN ('paid', 'refunded') THEN
    -- Henüz teslim yok. Aynı referansla onaydan sonra yeniden denenebilmeli.
    RETURN jsonb_build_object('ok', false, 'error', 'payment_not_paid');
  END IF;

  -- jsonb operatörleri (LIKE '"ref":"' ASLA — jsonb::text boşluklu render eder)
  IF EXISTS (
    SELECT 1 FROM public.refunds r
     WHERE r.payment_id = p_payment_id
       AND r.reason LIKE '{%'
       AND (r.reason::jsonb->>'kind') = 'payment_refund'
       AND (r.reason::jsonb->>'ref') = p_provider_ref
       AND (r.reason::jsonb->>'state') = 'applied'
  ) THEN
    RETURN jsonb_build_object(
      'ok', true,
      'noop', true,
      'result', 'already_applied'
    );
  END IF;

  v_beneficiary := COALESCE(v_payment.beneficiary_user_id, v_payment.user_id);

  IF v_payment.plan_id IS NOT NULL THEN
    SELECT * INTO v_plan FROM public.plans WHERE id = v_payment.plan_id;
  END IF;

  v_is_subscription := COALESCE(v_plan.is_premium, false)
    OR lower(COALESCE(v_plan.tier, '')) IN ('plus', 'sigma');
  v_period_days := COALESCE(NULLIF(to_jsonb(v_plan)->>'period_days', '')::integer, 30);
  v_plan_name := COALESCE(v_plan.name, 'Üyelik');

  -- Merkezi Kredi: ödemenin yazdığı kredi `paytr:<sipariş>` anahtarlı hak satırından (Paket Kredisi ya da Ek Kredi);
  -- geri alınacak havuz satırın türünden. Göçten önceki ödemelerde `pay_<sipariş>` satın alma satırı; havuz planın
  -- türünden (abonelik Paket Kredisi, değilse Ek Kredi).
  SELECT COALESCE(amount, delta, 0), entry_type, metadata, created_at
    INTO v_purchased, v_grant_type, v_grant_meta, v_grant_created
    FROM public.credit_ledger
   WHERE user_id = v_beneficiary
     AND idempotency_key = 'paytr:' || v_merchant_oid
     AND entry_type IN ('period_grant', 'topup_grant')
   LIMIT 1;
  IF v_grant_type IS NULL THEN
    SELECT COALESCE(delta, 0) INTO v_purchased
      FROM public.credit_ledger
     WHERE user_id = v_beneficiary
       AND idempotency_key = 'pay_' || v_merchant_oid
       AND entry_type = 'purchase'
     LIMIT 1;
    v_grant_type := CASE WHEN v_is_subscription THEN 'period_grant' ELSE 'topup_grant' END;
  END IF;
  v_purchased := GREATEST(COALESCE(v_purchased, 0), 0);

  -- Yalnız kesinleşen iadeler. Eski düz metinlerde kredi ayrıntısı bilinmiyor.
  WITH history AS (
    SELECT amount_try, CASE WHEN reason LIKE '{%' THEN reason::jsonb END AS detail
      FROM public.refunds
     WHERE payment_id = p_payment_id
  ), applied AS (
    SELECT amount_try,
           GREATEST((detail->>'reversed')::integer, 0) AS reversed,
           (detail->>'unrecovered')::integer AS unrecovered,
           (detail->>'to_reverse')::integer AS to_reverse
      FROM history
     WHERE detail IS NULL OR detail->>'state' = 'applied'
  )
  SELECT COALESCE(SUM(amount_try), 0),
         COALESCE(SUM(reversed), 0),
         CASE WHEN bool_or(unrecovered IS NULL AND to_reverse IS NULL) THEN NULL
              ELSE COALESCE(SUM(GREATEST(0, unrecovered, to_reverse - reversed)), 0)
         END
    INTO v_already_refunded, v_already_reversed, v_already_unrecovered
    FROM applied;

  -- Önceden iade edilmiş siparişin geçmişi eksik olsa da aboneliği yeniden düşürme.
  IF v_payment.status = 'refunded' THEN
    v_touch_subscription := false;
  END IF;

  v_refund_kurus := LEAST(p_refund_kurus, GREATEST(v_payment.amount_try - v_already_refunded, 0));
  IF v_refund_kurus <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'nothing_to_refund');
  END IF;

  v_is_full := (v_already_refunded + v_refund_kurus) >= v_payment.amount_try;
  -- Toplam iade tutarının kredi payını bir kez yuvarla. Önceki iadelerde
  -- harcanmış olan kredileri yeni bakiyeden yeniden tahsil etme. Ayrıntı
  -- yoksa önceki toplamın payını işlenmiş say.
  v_to_reverse := GREATEST(0,
    floor(v_purchased::numeric * (v_already_refunded + v_refund_kurus) / v_payment.amount_try)::integer
    - CASE WHEN v_already_unrecovered IS NULL THEN
        GREATEST(v_already_reversed, floor(v_purchased::numeric * v_already_refunded / v_payment.amount_try)::integer)
      ELSE v_already_reversed + v_already_unrecovered END
  );

  -- Abonelik satırı yenilemede yeniden kullanılır. Sipariş, hak sahibi, plan ve
  -- bitiş birlikte eşleşmeli. Güncel satın alma da önce aboneliği, sonra cüzdanı kilitler.
  IF v_is_subscription AND v_touch_subscription AND v_grant_type = 'period_grant'
     AND v_grant_meta->>'payment_id' = p_payment_id::text
     AND v_grant_meta->>'merchant_oid' = v_merchant_oid
     AND v_grant_meta->>'beneficiary' = v_beneficiary::text
     AND v_grant_meta->>'plan' = v_plan.slug THEN
    BEGIN
      v_grant_end := (v_grant_meta->>'expires_at')::timestamptz;
    EXCEPTION WHEN data_exception THEN
      v_grant_end := NULL;
    END;
    SELECT id, current_period_end INTO v_sub_id, v_sub_end
      FROM public.subscriptions
     WHERE user_id = v_beneficiary AND status = 'active'
       AND plan_id = v_payment.plan_id
       AND current_period_end = v_grant_end AND current_period_end > now()
     FOR UPDATE;
  END IF;

  SELECT * INTO v_wallet
    FROM public.credit_wallets
   WHERE user_id = v_beneficiary
   FOR UPDATE;

  IF v_is_subscription OR v_grant_type = 'period_grant' THEN
    -- Cüzdanın havuzunu daha yeni bir hak (promosyon dahil) değiştirmişse
    -- aynı bitiş tarihine denk gelse bile önceki siparişten kesinti yapılamaz.
    v_touch_subscription := v_sub_id IS NOT NULL
      AND v_wallet.period_expires_at IS NOT DISTINCT FROM v_sub_end
      AND NOT EXISTS (
        SELECT 1 FROM public.credit_ledger
         WHERE user_id = v_beneficiary AND entry_type = 'period_grant'
           AND created_at >= v_grant_created
           AND idempotency_key IS DISTINCT FROM 'paytr:' || v_merchant_oid
      );
  END IF;

  -- Geri alma yalnız ödemenin yazdığı havuzdan: Paket Kredisi (süresi dolmamışsa) ya da Ek Kredi. Harcanmış kısım
  -- geri alınamaz (`unrecovered`); bakiye eksiye düşmez.
  v_pool_available := CASE
    WHEN v_is_subscription OR v_grant_type = 'period_grant' THEN
      CASE WHEN v_touch_subscription THEN GREATEST(COALESCE(v_wallet.period_credits, 0), 0) ELSE 0 END
    ELSE GREATEST(COALESCE(v_wallet.bonus_topup_credits, 0), 0)
  END;
  v_total_before := GREATEST(COALESCE(v_wallet.period_credits, 0), 0) + GREATEST(COALESCE(v_wallet.bonus_topup_credits, 0), 0);
  v_reversed := LEAST(v_to_reverse, v_pool_available);
  v_unrecovered := v_to_reverse - v_reversed;

  IF v_is_subscription AND v_is_full AND v_touch_subscription THEN
    v_new_end := v_sub_end - make_interval(days => v_period_days);
    IF v_new_end <= now() THEN
      v_cancel_sub := true;
    ELSE
      v_shrink_end := v_new_end;
    END IF;
  END IF;

  IF v_is_full AND v_already_refunded = 0 THEN
    v_idempotency_key := 'payment_refund:' || v_merchant_oid || ':full';
  ELSE
    v_idempotency_key := 'payment_refund:' || v_merchant_oid || ':' || p_provider_ref;
  END IF;

  -- applying satırı (henüz applied değil — hata olursa transaction rollback)
  v_reason := jsonb_build_object(
    'state', 'applying',
    'ref', p_provider_ref,
    'source', COALESCE(NULLIF(p_source, ''), 'admin'),
    'kind', 'payment_refund',
    'merchant_oid', v_merchant_oid,
    'payment_id', p_payment_id,
    'actor_id', p_actor_id,
    'note', p_note,
    'to_reverse', v_to_reverse,
    'reversed', v_reversed,
    'unrecovered', v_unrecovered,
    'is_full', v_is_full,
    'cancel_subscription', v_cancel_sub,
    'shrink_period_end', v_shrink_end,
    'skip_subscription', NOT v_touch_subscription
  );

  -- Kimliği verilmiş kilit yalnız o ödeme ve referans için tamamlanabilir.
  SELECT id INTO v_refund_id
    FROM public.refunds r
   WHERE r.payment_id = p_payment_id
     AND (p_pending_refund_id IS NULL OR r.id = p_pending_refund_id)
     AND r.reason LIKE '{%'
     AND r.reason::jsonb->>'kind' = 'payment_refund'
     AND r.reason::jsonb->>'ref' = p_provider_ref
     AND r.reason::jsonb->>'state' IN ('pending', 'applying')
   ORDER BY created_at ASC
   LIMIT 1 FOR UPDATE;
  IF v_refund_id IS NOT NULL THEN
    UPDATE public.refunds
       SET amount_try = v_refund_kurus, reason = v_reason::text
     WHERE id = v_refund_id AND amount_try = p_refund_kurus;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'pending_refund_mismatch');
    END IF;
  ELSIF p_pending_refund_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'pending_refund_mismatch');
  ELSE
    INSERT INTO public.refunds (payment_id, amount_try, reason)
    VALUES (p_payment_id, v_refund_kurus, v_reason::text)
    RETURNING id INTO v_refund_id;
  END IF;

  IF v_reversed > 0 THEN
    SELECT balance_after INTO v_existing_ledger
      FROM public.credit_ledger
     WHERE user_id = v_beneficiary AND idempotency_key = v_idempotency_key
     LIMIT 1;

    IF v_existing_ledger IS NULL THEN
      -- Hata yutulmaz: tüm transaction (refunds satırı dahil) geri alınır (B1).
      UPDATE public.credit_wallets
         SET period_credits = period_credits - CASE WHEN v_grant_type = 'period_grant' THEN v_reversed ELSE 0 END,
             bonus_topup_credits = bonus_topup_credits - CASE WHEN v_grant_type = 'period_grant' THEN 0 ELSE v_reversed END,
             updated_at = now()
       WHERE user_id = v_beneficiary;
      INSERT INTO public.credit_ledger (
        user_id, delta, balance_before, balance_after, entry_type, feature_key, idempotency_key, amount,
        deducted_from_period, deducted_from_bonus, metadata
      ) VALUES (
        v_beneficiary, -v_reversed, v_total_before, v_total_before - v_reversed, 'adjustment', 'payment_refund',
        v_idempotency_key, v_reversed,
        CASE WHEN v_grant_type = 'period_grant' THEN v_reversed ELSE 0 END,
        CASE WHEN v_grant_type = 'period_grant' THEN 0 ELSE v_reversed END,
        jsonb_build_object('reason', 'payment_refund:' || COALESCE(v_merchant_oid, ''), 'pool',
          CASE WHEN v_grant_type = 'period_grant' THEN 'period' ELSE 'bonus' END)
      );
    ELSE
      v_reversed := abs((
        SELECT delta FROM public.credit_ledger
         WHERE user_id = v_beneficiary AND idempotency_key = v_idempotency_key
         LIMIT 1
      ));
      v_unrecovered := GREATEST(v_to_reverse - v_reversed, 0);
    END IF;
  END IF;

  IF v_cancel_sub AND v_sub_id IS NOT NULL THEN
    UPDATE public.subscriptions
       SET status = 'cancelled', updated_at = now()
     WHERE id = v_sub_id AND status = 'active';

    UPDATE public.credit_wallets
       SET free_allowance_remaining = 0,
           period_ends_at = now() - interval '1 second',
           -- Merkezi Kredi: Paket Kredisi süresi doldurulur; kalan kısmı bir sonraki işlemde
           -- `credit_expire_period` deftere yazarak sıfırlar.
           period_expires_at = LEAST(COALESCE(period_expires_at, now()), now() - interval '1 second'),
           updated_at = now()
     WHERE user_id = v_beneficiary;
  ELSIF v_shrink_end IS NOT NULL AND v_sub_id IS NOT NULL THEN
    UPDATE public.subscriptions
       SET current_period_end = v_shrink_end, updated_at = now()
     WHERE id = v_sub_id AND status = 'active';
  END IF;

  IF v_is_full AND v_payment.status = 'paid' THEN
    UPDATE public.payments
       SET status = 'refunded', updated_at = now()
     WHERE id = p_payment_id AND status = 'paid';
  END IF;

  -- applied EN SONDA
  v_reason := v_reason || jsonb_build_object(
    'state', 'applied',
    'reversed', v_reversed,
    'unrecovered', v_unrecovered
  );
  UPDATE public.refunds
     SET reason = v_reason::text, amount_try = v_refund_kurus
   WHERE id = v_refund_id;

  INSERT INTO public.notifications (user_id, title, body)
  VALUES (
    v_beneficiary,
    CASE
      WHEN v_cancel_sub THEN 'Üyeliğin iade nedeniyle sonlandı'
      ELSE 'Ödemen iade edildi'
    END,
    CASE
      WHEN v_cancel_sub THEN
        'Ödemen iade edildi. ' || v_plan_name || ' üyeliğin iade nedeniyle sonlandı.'
      WHEN v_reversed > 0 THEN
        'Ödemen iade edildi. Hesabından ' || v_reversed || ' kredi geri alındı.'
      ELSE
        'Ödemen iade edildi.'
    END
  );

  RETURN jsonb_build_object(
    'ok', true,
    'refund_id', v_refund_id,
    'reversed', v_reversed,
    'unrecovered', v_unrecovered,
    'to_reverse', v_to_reverse,
    'is_full', v_is_full,
    'cancel_subscription', v_cancel_sub,
    'shrink_period_end', v_shrink_end,
    'skip_subscription', NOT v_touch_subscription,
    'message', 'İade işlendi.'
  );
END;
$BODY$;

REVOKE ALL ON FUNCTION public.apply_payment_refund(
  uuid, integer, text, text, uuid, text, uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_payment_refund(
  uuid, integer, text, text, uuid, text, uuid
) TO service_role;

commit;

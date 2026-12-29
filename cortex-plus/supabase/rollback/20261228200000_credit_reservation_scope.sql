-- Önceki işlev. Açık işlemler kendi ledger_key alanıyla kapanır.
BEGIN;
-- Geri dönüşte tahta üretimi kapalı kalır. Eski sunucu çift kesinti yapamaz.
DROP FUNCTION IF EXISTS public.credit_reserve_board_v2(uuid, integer, text);
CREATE OR REPLACE FUNCTION public.credit_reserve_amount(
  p_user_id uuid,
  p_action_code text,
  p_amount integer,
  p_idempotency_key text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_previous public.credit_reservations%ROWTYPE;
  v_attempt integer := 1;
  v_ledger_key text;
  r jsonb;
  v_res_id uuid;
BEGIN
  IF p_action_code = 'BOARD_LESSON_GENERATE' THEN RAISE EXCEPTION 'board_update_required'; END IF;
  IF p_user_id IS NULL OR COALESCE(p_idempotency_key, '') = '' OR COALESCE(p_action_code, '') = '' THEN
    RAISE EXCEPTION 'invalid_credit_request';
  END IF;

  -- Kilit sırası her yerde aynı: cüzdan → rezervasyon.
  INSERT INTO public.credit_wallets (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
  PERFORM 1 FROM public.credit_wallets WHERE user_id = p_user_id FOR UPDATE;

  SELECT * INTO v_previous FROM public.credit_reservations
   WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key FOR UPDATE;
  IF FOUND THEN
    IF v_previous.action_code <> p_action_code THEN RAISE EXCEPTION 'operation_action_mismatch'; END IF;
    -- Süren ya da bitmiş aynı işlem: ikinci kesinti yok, aynı rezervasyon döner.
    IF v_previous.status <> 'refunded' THEN RETURN v_previous.id; END IF;
    v_attempt := v_previous.attempt + 1;
  END IF;

  -- Eski sistemin defter anahtarlarıyla çakışmasın diye yeni kesintiler "mk:" önekli.
  v_ledger_key := 'mk:' || p_idempotency_key
    || CASE WHEN v_attempt > 1 THEN ':attempt:' || v_attempt::text ELSE '' END;
  r := public.deduct_user_credits(
    p_user_id, p_amount, p_action_code, v_ledger_key,
    COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object('action_code', p_action_code, 'attempt', v_attempt)
  );
  IF NOT COALESCE((r ->> 'ok')::boolean, false) THEN
    RAISE EXCEPTION 'insufficient_credits:%:%', COALESCE(r ->> 'required', '0'), COALESCE(r ->> 'available', '0');
  END IF;

  IF v_previous.id IS NOT NULL THEN
    UPDATE public.credit_reservations
       SET operation_key = COALESCE(operation_key, p_idempotency_key),
           idempotency_key = p_idempotency_key || ':refunded:' || id::text
     WHERE id = v_previous.id;
  END IF;

  INSERT INTO public.credit_reservations (
    user_id, action_code, amount, free_spent, idempotency_key, operation_key, attempt, ledger_key
  ) VALUES (
    p_user_id, p_action_code, COALESCE((r ->> 'charged')::integer, 0),
    COALESCE((r ->> 'deducted_from_period')::integer, 0), p_idempotency_key, p_idempotency_key, v_attempt,
    v_ledger_key
  ) RETURNING id INTO v_res_id;

  UPDATE public.credit_ledger SET reference_id = v_res_id
   WHERE user_id = p_user_id AND idempotency_key = v_ledger_key;

  RETURN v_res_id;
END;
$$;

REVOKE ALL ON FUNCTION public.credit_reserve_amount(uuid, text, integer, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_reserve_amount(uuid, text, integer, text, jsonb) TO service_role;
COMMIT;

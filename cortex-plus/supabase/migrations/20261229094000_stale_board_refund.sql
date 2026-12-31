-- K066 / 8.5. Yalnız süresi geçmiş, henüz teslim edilmemiş tahta.
-- Eski sürümün kesinleştirdiği bir işi teslim bulunamadı diye geri alma.
BEGIN;
CREATE OR REPLACE FUNCTION public.refund_stale_board_reservation(
  p_user_id uuid, p_reservation_id uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  r public.credit_reservations%ROWTYPE;
  d public.credit_ledger%ROWTYPE;
BEGIN
  -- credit_commit / credit_refund ile aynı kilit sırası. Uygulamanın
  -- listelediği andan sonra sonuçlanan işlem burada yeniden denetlenir.
  PERFORM 1 FROM public.credit_wallets WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO r FROM public.credit_reservations
    WHERE id = p_reservation_id AND user_id = p_user_id
      AND action_code = 'BOARD_LESSON_GENERATE' AND status = 'pending'
      AND created_at < now() - interval '10 minutes'
      AND updated_at < now() - interval '10 minutes'
      AND amount > 0 AND ledger_key IS NOT NULL
    FOR UPDATE;
  IF NOT FOUND OR r.attempt IS NULL OR r.attempt < 1
     OR r.idempotency_key !~ ('^board:' || p_user_id::text || ':[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$')
     OR r.ledger_key NOT IN (
       'mk2:' || p_user_id::text || ':' || r.attempt::text || ':' || r.idempotency_key,
       'mk:' || r.idempotency_key || CASE WHEN r.attempt > 1 THEN ':attempt:' || r.attempt::text ELSE '' END
     ) THEN RETURN false; END IF;

  -- Tarife değişmiş olabilir. Yalnız o ayırmanın gerçek kesintisi ve havuzları.
  SELECT * INTO d FROM public.credit_ledger
    WHERE user_id = r.user_id AND idempotency_key = r.ledger_key
      AND reference_id = r.id AND entry_type = 'debit' AND action_code = r.action_code
      AND amount = r.amount AND delta = -r.amount
      AND deducted_from_period >= 0 AND deducted_from_bonus >= 0
      AND deducted_from_period + deducted_from_bonus = r.amount
      AND deducted_from_period = r.free_spent
    FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM public.credit_ledger
      WHERE user_id = r.user_id AND (idempotency_key = 'refund:' || r.ledger_key
        OR (entry_type = 'refund' AND reference_id = d.id))) THEN RETURN false; END IF;

  PERFORM public.credit_refund(r.id);
  IF NOT EXISTS (SELECT 1 FROM public.credit_ledger
      WHERE user_id = r.user_id AND idempotency_key = 'refund:' || r.ledger_key
        AND entry_type = 'refund' AND reference_id = d.id AND delta = r.amount AND amount = r.amount)
    OR NOT EXISTS (SELECT 1 FROM public.credit_reservations WHERE id = r.id AND status = 'refunded')
  THEN RAISE EXCEPTION 'board_refund_unverified'; END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.refund_stale_board_reservation(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_stale_board_reservation(uuid, uuid) TO service_role;
COMMIT;

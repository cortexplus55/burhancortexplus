-- K093. Önce bu göç uygulanır. Başarılı gönderim kaydı ve gönderim hakkı ayrıdır.
-- Sağlayıcı yanıt vermeden süreç kapanırsa aynı gün yeni otomatik teslim denenmez.
CREATE UNIQUE INDEX IF NOT EXISTS audit_daily_digest_claim_day
  ON public.audit_logs (entity_id) WHERE action = 'ops.daily_digest.claim';

CREATE OR REPLACE FUNCTION public.claim_daily_digest(p_day date)
RETURNS text
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  day_key text := to_char(p_day, 'YYYY-MM-DD');
BEGIN
  IF day_key IS NULL THEN RAISE EXCEPTION 'missing_digest_day'; END IF;
  -- Önceki sürüm ve yönetici panelinden başarıyla gönderilmiş özetleri koru.
  IF EXISTS (SELECT 1 FROM public.audit_logs
             WHERE action = 'ops.daily_digest' AND entity_id = day_key)
  THEN RETURN 'already_sent'; END IF;

  INSERT INTO public.audit_logs(action, entity_type, entity_id)
    VALUES ('ops.daily_digest.claim', 'day', day_key)
    ON CONFLICT (entity_id) WHERE action = 'ops.daily_digest.claim' DO NOTHING;
  IF FOUND THEN RETURN 'claimed'; END IF;
  RETURN 'already_claimed';
END;
$$;

REVOKE ALL ON FUNCTION public.claim_daily_digest(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_daily_digest(date) TO service_role;

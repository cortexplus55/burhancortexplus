-- 10.10 / K066. Eski stüdyo sunucusu durum sorgusunu da yeni üretim
-- sayıp rastgele anahtar üretir. Yeni ayırmayı aynı cüzdan işlemi içinde
-- geri al. Mevcut kayıtların kesinleşmesi ve iadesi UPDATE ile sürer.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE OR REPLACE FUNCTION public.reject_legacy_studio_podcast()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'podcast_update_required';
END;
$$;
REVOKE ALL ON FUNCTION public.reject_legacy_studio_podcast() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER reject_legacy_studio_podcast
  BEFORE INSERT ON public.credit_reservations
  FOR EACH ROW WHEN (
    NEW.action_code = 'PODCAST_GENERATE'
    AND NEW.idempotency_key LIKE 'studio-podcast:%'
    AND NEW.idempotency_key NOT LIKE 'studio-podcast:request:%'
  ) EXECUTE FUNCTION public.reject_legacy_studio_podcast();
COMMIT;

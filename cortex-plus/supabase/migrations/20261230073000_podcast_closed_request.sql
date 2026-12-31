-- K048. İki POST da ilk okumada boş sonuç alabilir. İkincisi cüzdan
-- kilidini ancak iade bittikten sonra alırsa credit_reserve_amount eski
-- anahtarı taşıyıp attempt=2 yazmaya çalışır. Aynı işlemdeki kesintiyi ve
-- anahtar değişikliğini birlikte geri al. Yeni onay ayrı anahtarla gelir.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE OR REPLACE FUNCTION public.reject_closed_studio_podcast()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'podcast_request_closed';
END;
$$;
REVOKE ALL ON FUNCTION public.reject_closed_studio_podcast() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER reject_closed_studio_podcast
  BEFORE INSERT ON public.credit_reservations
  FOR EACH ROW WHEN (
    NEW.action_code = 'PODCAST_GENERATE'
    AND NEW.idempotency_key LIKE 'studio-podcast:request:%'
    AND NEW.attempt > 1
  ) EXECUTE FUNCTION public.reject_closed_studio_podcast();
COMMIT;

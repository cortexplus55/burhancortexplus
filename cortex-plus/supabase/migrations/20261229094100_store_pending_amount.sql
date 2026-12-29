-- K069. Eski veya yeni uygulama üzerinden kesinleştirilen bir mağaza
-- siparişinin kayıtlı bedeli doğrulanamıyorsa hak ve dönem de geri alınır.
-- Eski tahsilatları, iadeleri ve web siparişlerini yeniden fiyatlandırma.
BEGIN;
CREATE OR REPLACE FUNCTION public.check_pending_store_amount()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM public.plans
    WHERE id = OLD.plan_id AND price_try = OLD.amount_try AND price_try > 0
    FOR SHARE;
  IF NOT FOUND OR NEW.amount_try IS DISTINCT FROM OLD.amount_try
     OR NEW.plan_id IS DISTINCT FROM OLD.plan_id OR NEW.merchant_oid IS DISTINCT FROM OLD.merchant_oid
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.beneficiary_user_id IS DISTINCT FROM OLD.user_id
     OR OLD.beneficiary_user_id IS DISTINCT FROM OLD.user_id
  THEN RAISE EXCEPTION 'pending_store_amount_unverified'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.check_pending_store_amount() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER check_pending_store_amount
  BEFORE UPDATE OF status ON public.payments
  FOR EACH ROW WHEN (OLD.merchant_oid LIKE 'RC%' AND OLD.status = 'pending' AND NEW.status = 'paid')
  EXECUTE FUNCTION public.check_pending_store_amount();
COMMIT;

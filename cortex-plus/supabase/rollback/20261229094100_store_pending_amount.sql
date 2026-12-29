BEGIN;
DROP TRIGGER IF EXISTS check_pending_store_amount ON public.payments;
DROP FUNCTION IF EXISTS public.check_pending_store_amount();
COMMIT;

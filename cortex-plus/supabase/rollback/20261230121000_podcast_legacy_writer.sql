-- Yalnız yazıcısız, yalıtılmış şema provası. Uygulama geri dönüşünde
-- bu koruma yerinde kalır. Eski sunucu sorguyu üretim sayabilir.
BEGIN;
SET LOCAL lock_timeout = '3s';
DROP TRIGGER IF EXISTS reject_legacy_studio_podcast ON public.credit_reservations;
DROP FUNCTION IF EXISTS public.reject_legacy_studio_podcast();
COMMIT;

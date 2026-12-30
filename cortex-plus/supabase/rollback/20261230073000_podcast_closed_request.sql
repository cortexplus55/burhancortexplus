-- Yalnız ilgili yazıcılar durduktan sonra. Önceki sürüm geç gelen isteği tekrar ücretlendirebilir.
BEGIN;
SET LOCAL lock_timeout = '3s';
DROP TRIGGER IF EXISTS reject_closed_studio_podcast ON public.credit_reservations;
DROP FUNCTION IF EXISTS public.reject_closed_studio_podcast();
COMMIT;

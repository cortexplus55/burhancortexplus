-- Önce eski göndericiye dön. Denetim geçmişi korunur.
BEGIN;
DROP FUNCTION IF EXISTS public.claim_daily_digest(date);
DROP INDEX IF EXISTS public.audit_daily_digest_claim_day;
COMMIT;

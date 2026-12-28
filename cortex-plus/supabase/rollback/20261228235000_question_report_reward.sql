-- Önce itirazları işleyen sunucuyu önceki sürüme döndür. Kredi, yıldız ve bildirim kayıtları korunur.
BEGIN;
DROP FUNCTION IF EXISTS public.settle_question_report_reward(uuid, uuid, integer, integer, integer);
COMMIT;

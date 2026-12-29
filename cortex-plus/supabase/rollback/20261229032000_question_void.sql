-- Önce önceki uygulamaya dön. İade, kesin iptal ve yeniden seçim korumaları saklanır.
BEGIN;
REVOKE EXECUTE ON FUNCTION public.review_question_void(uuid,uuid,text,text) FROM service_role;
DROP TRIGGER IF EXISTS exam_question_charge ON public.credit_reservations;
COMMIT;

-- Çağıran uygulama geri çekildikten sonra. Ödeme ve kredi geçmişi korunur.
DROP FUNCTION IF EXISTS public.refund_stale_board_reservation(uuid, uuid);

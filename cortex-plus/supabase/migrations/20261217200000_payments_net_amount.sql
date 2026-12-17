-- M1 (17 Aralık 2026): mağaza (RevenueCat) satın almasında komisyon ve vergi sonrası elimize geçen tutar, kuruş.
-- Yalnız ekler; boş açılır. Kod sütun yokken de çalışır (yazım sessizce atlanır, gelir raporu liste fiyatıyla kalır).
-- PayTR ödemeleri bu sütunu doldurmaz: onların komisyonu Kurucu Kokpiti'ndeki oranla hesaplanır.
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS net_amount_try integer CHECK (net_amount_try IS NULL OR net_amount_try >= 0);
COMMENT ON COLUMN public.payments.net_amount_try IS 'Mağaza satın almasında komisyon ve vergi sonrası net tutar (kuruş); PayTR''de boş.';

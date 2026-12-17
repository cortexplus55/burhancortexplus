-- U1 (17 Aralık 2026): ilk açılış hunisine web platformu. Yalnız CHECK genişler (ios, android, web); satır, kimlik ve
-- işlev değişmez. Kod göçsüz çalışır: web sayımı CHECK'e takılır ve sessizce düşer (rota hatayı yalnız günlüğe yazar).
ALTER TABLE public.first_run_metric_daily DROP CONSTRAINT IF EXISTS first_run_metric_daily_platform_check;
ALTER TABLE public.first_run_metric_daily
  ADD CONSTRAINT first_run_metric_daily_platform_check CHECK (platform IN ('ios', 'android', 'web'));

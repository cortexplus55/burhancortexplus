-- İlk açılış hunisi, kimliksiz günlük sayaç (10 Aralık 2026, L-1).
-- Yalnız ekler: yeni tablo + tek SQL işlevi. Kullanıcı, cihaz, IP, çerez ya da sürüm sütunu YOK.
-- Sıra: kod yayınından önce ya da sonra fark etmez. Kod tablo/işlev yokken 204 döner ve yazmaz (`PGRST202` yutulur);
-- kokpit kartı "okunamadı" der. Kayıt satırı:
--   insert into supabase_migrations.schema_migrations (version, name) values ('20261210140000', 'first_run_metric')
--     on conflict (version) do nothing;

CREATE TABLE IF NOT EXISTS public.first_run_metric_daily (
  day date NOT NULL,
  platform text NOT NULL CHECK (platform IN ('ios', 'android')),
  step text NOT NULL CHECK (step ~ '^[a-z]{2,16}$'),
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (day, platform, step)
);

ALTER TABLE public.first_run_metric_daily ENABLE ROW LEVEL SECURITY;
-- Politika yok: tarayıcı rolleri okuyamaz ve yazamaz. Yalnız sunucu anahtarı (service_role).
REVOKE ALL ON TABLE public.first_run_metric_daily FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.first_run_metric_daily TO service_role;

CREATE OR REPLACE FUNCTION public.bump_first_run_metric(p_day date, p_platform text, p_step text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  INSERT INTO public.first_run_metric_daily AS m (day, platform, step, count)
  VALUES (p_day, p_platform, p_step, 1)
  ON CONFLICT (day, platform, step) DO UPDATE SET count = m.count + 1;
$$;

REVOKE EXECUTE ON FUNCTION public.bump_first_run_metric(date, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bump_first_run_metric(date, text, text) TO service_role;

COMMENT ON TABLE public.first_run_metric_daily IS
  'İlk açılış hunisi: gün, platform ve adım başına toplam giriş sayısı. Kimlik taşımaz (L-1, 10 Aralık 2026).';

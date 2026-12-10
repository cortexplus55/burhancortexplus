-- Güvenlik: sabit search_path ve tetikleyici fonksiyonlarının çağrı izni (10 Aralık 2026, L-1).
-- Yalnız YETKİ ve AYAR değiştirir; hiçbir tabloya, satıra ya da fonksiyon gövdesine dokunmaz. İki kez çalışınca aynı
-- sonuç. Kayıt satırı:
--   insert into supabase_migrations.schema_migrations (version, name) values ('20261210130000', 'guvenlik_search_path')
--     on conflict (version) do nothing;
--
-- Sıra: koddan önce ya da sonra fark etmez (kod bu fonksiyonları değiştirmez; davranış aynı kalır).
--
-- 1) Supabase danışmanı "function_search_path_mutable": aşağıdaki dokuz fonksiyonda search_path tanımsızdı (10 Aralık
--    2026'da canlıda pg_proc.proconfig okundu: hepsi NULL). Fonksiyon bulunmazsa (yerel kurulum, eski şema) atlanır.
-- 2) İki tetikleyici fonksiyonu SECURITY DEFINER ve PUBLIC / anon / authenticated tarafından çağrılabilir durumdaydı.
--    Tetikleyici olarak çalışmaları için EXECUTE izni gerekmez (Postgres izni tetikleyici oluşturulurken denetler);
--    doğrudan RPC ile çağrılmaları ise hiçbir işe yaramaz ve danışman uyarısıdır. İzin geri alınır.
--    Bekçi (PGlite): göçten sonra authenticated yazımında iki tetikleyici de çalışmaya devam eder.

DO $$
DECLARE
  sig text;
BEGIN
  FOREACH sig IN ARRAY ARRAY[
    'public.stars_today()',
    'public.stars_week_start(date)',
    'public.star_display_name(text)',
    'public.plus_only_action(text)',
    'public.free_meter_limit(text)',
    'public.free_period_key(text, timestamp with time zone)',
    'public.normalize_email(text)',
    'public.unverified_allowance()',
    'public.welcome_credit_amount()'
  ] LOOP
    IF to_regprocedure(sig) IS NOT NULL THEN
      EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', sig);
    END IF;
  END LOOP;
END
$$;

DO $$
DECLARE
  sig text;
BEGIN
  FOREACH sig IN ARRAY ARRAY[
    'public.consent_records_stamp_profile()',
    'public.profiles_canonical_email_guard()'
  ] LOOP
    IF to_regprocedure(sig) IS NOT NULL THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', sig);
    END IF;
  END LOOP;
END
$$;

-- Doğrulama:
--   select p.proname, p.proconfig,
--          has_function_privilege('anon', p.oid, 'execute') as anon_exec,
--          has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname in ('stars_today','stars_week_start','star_display_name','plus_only_action',
--      'free_meter_limit','free_period_key','normalize_email','unverified_allowance','welcome_credit_amount',
--      'consent_records_stamp_profile','profiles_canonical_email_guard')
--    order by 1;

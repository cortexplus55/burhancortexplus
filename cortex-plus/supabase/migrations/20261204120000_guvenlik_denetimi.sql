-- Güvenlik denetimi (4 Aralık 2026): SECURITY DEFINER işlevlerinin sıkılaştırılması.
--
-- Yalnız yetki ve ayar değiştirir; işlev gövdesi, tablo ve veri değişmez. Kod bu göçten bağımsız çalışır
-- (uygulamanın çağırdığı her işlev, çağrıldığı rolle açık kalır). Canlıya SQL ekranında, kayıt satırıyla:
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261204120000', 'guvenlik_denetimi') on conflict (version) do nothing;
--
-- 1) search_path sabitlenmemiş yedi SECURITY DEFINER işlevi (Eylül 2026'nın davet, günlük bulmaca ve kullanıcı
--    uygulamaları göçleri). Sabitlenmemiş search_path'te çağıran, kendi şemasına aynı adlı bir tablo ya da işlev
--    koyup tanımlayıcının (postgres) yetkisiyle çalıştırabilir. Gövdeler yalnız public tablolarını ve pg_catalog
--    işlevlerini kullanıyor (4 Aralık 2026'da göçlerden okundu): `public, pg_temp` davranışı değiştirmez.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND p.proname IN (
        'referral_multiplier', 'referral_summary',
        'puzzle_submit', 'puzzle_leaderboard', 'puzzle_my_day',
        'increment_user_app_view', 'user_app_feed'
      )
      AND NOT EXISTS (
        SELECT 1 FROM unnest(coalesce(p.proconfig, '{}'::text[])) AS c WHERE c LIKE 'search_path=%'
      )
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', r.sig);
  END LOOP;
END $$;

-- 2) Başka bir kullanıcının kimliğini alıp bilgi döndüren ya da yazan işlevler istemciye kapalı.
--    - account_verified(p_user_id): herhangi bir hesabın doğrulanmış olup olmadığını söylüyordu (anon dahil).
--    - referral_counted(p_user_id), referral_multiplier(p_user_id): başka bir öğrencinin davet listesini ve
--      çarpanını döndürüyordu.
--    - increment_prep_view(p_prep_id, p_viewer): oturumsuz çağrıda izleyici kimliği parametreden alınıyordu;
--      yalnız sunucu (`/api/school`, servis anahtarı) çağırır.
--    Bu işlevleri çağıran her SQL işlevi SECURITY DEFINER (tanımlayıcının yetkisiyle çalışır); hiçbir politika
--    (RLS) bunları kullanmıyor. Uygulama yalnız servis anahtarıyla çağırır.
--    Emekli özellikler (günlük bulmaca, kullanıcı uygulamaları, laboratuvar sayaçları; arayüz 2026 Eylül'de
--    kalktı, tablolar bilerek duruyor) da istemciye kapanır.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'account_verified', 'referral_counted', 'referral_multiplier', 'increment_prep_view',
        'puzzle_submit', 'puzzle_leaderboard', 'puzzle_my_day',
        'increment_user_app_view', 'user_app_feed', 'lab_app_stats'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

-- 3) Öğrencinin kendi oturumuyla çağırdığı işlevler (auth.uid() ile kendi verisini okur): oturumsuz (anon)
--    çağrıya kapalı, oturumlu öğrenciye açık.
--    - school_feed, school_summary: Okulum sayfası.
--    - referral_summary: Davet sayfası.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('school_feed', 'school_summary', 'referral_summary')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.sig);
  END LOOP;
END $$;

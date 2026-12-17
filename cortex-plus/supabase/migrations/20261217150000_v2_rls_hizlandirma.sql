-- V2 (17 Aralık 2026): satır güvenliği kurallarını hızlandırma. Kimin hangi satırı gördüğü DEĞİŞMEZ.
-- Canlı Supabase uyarıları (17 Aralık okundu): 112 politika auth.uid()/auth.jwt()'i her satırda yeniden çağırıyor
-- (auth_rls_initplan), 5 tabloda aynı rol ve işlem için birden çok izin verici politika var (25 uyarı, rol başına),
-- credit_ledger'da birebir aynı iki indeks var.
--
-- 1) auth.uid(), auth.jwt(), auth.role() çağrıları (select auth.uid()) biçimine çevrilir: sorgu başına bir kez hesaplanır.
--    Anlam aynı (kararlı fonksiyon, sorgu içinde değişmez). Zaten sarılı olanlara dokunulmaz; iki kez çalışınca aynı sonuç.
-- 2) Aynı rol ve işlem için birden çok izin verici politika tek politikada birleşir (classrooms, parent_student_links,
--    plans, user_apps): SELECT ve UPDATE için ifadeler OR'lanır, ALL politikaları INSERT/UPDATE/DELETE'e bölünür.
--    Erişim kapsamı birebir aynı (testte PGlite'ta önce/sonra karşılaştırılıyor).
-- 3) credit_ledger: ledger_user_idx kaldırılır (credit_ledger_user_created_idx birebir aynı tanımla kalır).
--
-- Geri alma: supabase/rollback/20261217_v2_rls_geri_al.sql (yedek tablodan özgün tanımları geri yazar).
-- Canlıya yalnız Burhan "uygula" deyince.

-- 0) Yedek: dokunulacak politikaların özgün tanımı (yalnız ilk çalıştırmada yazılır). Tarayıcıya kapalı.
CREATE TABLE IF NOT EXISTS public.rls_policy_backup_v2 (
  tablename text NOT NULL,
  policyname text NOT NULL,
  cmd text NOT NULL,
  permissive text NOT NULL,
  roles text[] NOT NULL,
  qual text,
  with_check text,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tablename, policyname)
);
ALTER TABLE public.rls_policy_backup_v2 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rls_policy_backup_v2 FROM PUBLIC, anon, authenticated;

INSERT INTO public.rls_policy_backup_v2 (tablename, policyname, cmd, permissive, roles, qual, with_check)
SELECT p.tablename, p.policyname, p.cmd, p.permissive, p.roles::text[], p.qual, p.with_check
  FROM pg_policies p
 WHERE p.schemaname = 'public'
   AND (
     -- Yalnız değişecek olanlar: sarılmamış çağrı taşıyanlar (ikinci çalıştırmada yeni politikalar yedeğe girmez).
     (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) ~ '(?<!SELECT )auth\.(uid|jwt|role)\(\)'
     OR (p.tablename, p.policyname) IN (
       ('classrooms', 'class_member_read'), ('classrooms', 'class_teacher'),
       ('parent_student_links', 'psl_parent_manage'), ('parent_student_links', 'psl_student_read'),
       ('parent_student_links', 'psl_student_respond'),
       ('plans', 'plans_held_by_user'), ('plans', 'plans_public'),
       ('user_apps', 'user_apps_owner'), ('user_apps', 'user_apps_school_read')
     )
   )
ON CONFLICT (tablename, policyname) DO NOTHING;

-- 1) auth.* çağrılarını sorgu başına bir kez hesaplanan alt sorguya sar.
DO $$
DECLARE
  r record;
  nq text;
  nc text;
  stmt text;
BEGIN
  FOR r IN
    SELECT tablename, policyname, qual, with_check
      FROM pg_policies
     WHERE schemaname = 'public'
       AND (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ 'auth\.(uid|jwt|role)\(\)'
  LOOP
    nq := CASE WHEN r.qual IS NULL THEN NULL
               ELSE regexp_replace(r.qual, '(?<!SELECT )auth\.(uid|jwt|role)\(\)', '(select auth.\1())', 'g') END;
    nc := CASE WHEN r.with_check IS NULL THEN NULL
               ELSE regexp_replace(r.with_check, '(?<!SELECT )auth\.(uid|jwt|role)\(\)', '(select auth.\1())', 'g') END;
    IF nq IS DISTINCT FROM r.qual OR nc IS DISTINCT FROM r.with_check THEN
      stmt := format('ALTER POLICY %I ON public.%I', r.policyname, r.tablename);
      IF nq IS NOT NULL THEN stmt := stmt || ' USING (' || nq || ')'; END IF;
      IF nc IS NOT NULL THEN stmt := stmt || ' WITH CHECK (' || nc || ')'; END IF;
      EXECUTE stmt;
    END IF;
  END LOOP;
END $$;

-- 2) Birden çok izin verici politikayı birleştir. Her blok yalnız özgün politikalar yerindeyse çalışır (iki kez
--    çalıştırmak bir şey değiştirmez).

-- classrooms: SELECT için class_member_read zaten class_teacher'ı kapsar; class_teacher (ALL) yazma işlemlerine bölünür.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'classrooms' AND policyname = 'class_teacher') THEN
    CREATE POLICY class_teacher_insert ON public.classrooms AS PERMISSIVE FOR INSERT TO public
      WITH CHECK ((teacher_id = (select auth.uid())) OR is_admin((select auth.uid())));
    CREATE POLICY class_teacher_update ON public.classrooms AS PERMISSIVE FOR UPDATE TO public
      USING ((teacher_id = (select auth.uid())) OR is_admin((select auth.uid())));
    CREATE POLICY class_teacher_delete ON public.classrooms AS PERMISSIVE FOR DELETE TO public
      USING ((teacher_id = (select auth.uid())) OR is_admin((select auth.uid())));
    DROP POLICY class_teacher ON public.classrooms;
  END IF;
END $$;

-- parent_student_links: SELECT ve UPDATE tek politikada; veli politikası (ALL) INSERT ve DELETE'e bölünür.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'parent_student_links' AND policyname = 'psl_parent_manage') THEN
    CREATE POLICY psl_select ON public.parent_student_links AS PERMISSIVE FOR SELECT TO public
      USING ((parent_id = (select auth.uid())) OR is_admin((select auth.uid())) OR (student_id = (select auth.uid())));
    CREATE POLICY psl_update ON public.parent_student_links AS PERMISSIVE FOR UPDATE TO public
      USING ((parent_id = (select auth.uid())) OR is_admin((select auth.uid())) OR (student_id = (select auth.uid())))
      WITH CHECK ((parent_id = (select auth.uid())) OR is_admin((select auth.uid())) OR (student_id = (select auth.uid())));
    CREATE POLICY psl_parent_insert ON public.parent_student_links AS PERMISSIVE FOR INSERT TO public
      WITH CHECK ((parent_id = (select auth.uid())) OR is_admin((select auth.uid())));
    CREATE POLICY psl_parent_delete ON public.parent_student_links AS PERMISSIVE FOR DELETE TO public
      USING ((parent_id = (select auth.uid())) OR is_admin((select auth.uid())));
    DROP POLICY psl_parent_manage ON public.parent_student_links;
    DROP POLICY IF EXISTS psl_student_read ON public.parent_student_links;
    DROP POLICY IF EXISTS psl_student_respond ON public.parent_student_links;
  END IF;
END $$;

-- plans: rol başına TEK politika. Oturumlu öğrenci etkin planları ve elinde tuttuğu planları, ziyaretçi (anon) yalnız
-- etkin planları görür; kapsam öncekiyle birebir aynı.
-- 17 Aralık 2026 denetimi (canlıda salt okuma denemesiyle doğrulandı): ilk sürüm iki politikayı TO public tek politikada
-- birleştiriyordu. O zaman ziyaretçinin sorgu planına subscriptions ve payments girer; onların politikaları (subs_own,
-- pay_own) is_admin() çağırır ve anon'un bu işlevde EXECUTE izni yoktur. Postgres işlev iznini yürütme başlarken
-- denetlediği için ziyaretçinin HER plans okuması "permission denied for function is_admin" ile düşerdi: ana sayfa,
-- fiyat sayfası, sınav açılış sayfaları ve /llms.txt fiyatsız kalırdı. Temiz veritabanı ve eski test bunu görmüyordu.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'plans' AND policyname = 'plans_held_by_user') THEN
    CREATE POLICY plans_public_anon ON public.plans AS PERMISSIVE FOR SELECT TO anon
      USING (active = true);
    CREATE POLICY plans_select ON public.plans AS PERMISSIVE FOR SELECT TO authenticated
      USING (
        (active = true)
        OR (EXISTS (SELECT 1 FROM subscriptions s WHERE s.plan_id = plans.id AND s.user_id = (select auth.uid())))
        OR (EXISTS (SELECT 1 FROM payments p WHERE p.plan_id = plans.id
                      AND (p.user_id = (select auth.uid()) OR p.beneficiary_user_id = (select auth.uid()))))
      );
    DROP POLICY plans_held_by_user ON public.plans;
    DROP POLICY IF EXISTS plans_public ON public.plans;
  END IF;
END $$;

-- user_apps: sahibin okuması ve okul okuması tek SELECT politikasında; sahip politikası (ALL) yazma işlemlerine bölünür.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_apps' AND policyname = 'user_apps_owner') THEN
    CREATE POLICY user_apps_select ON public.user_apps AS PERMISSIVE FOR SELECT TO public
      USING (
        (user_id = (select auth.uid()))
        OR ((visibility = 'school'::text) AND (EXISTS (
              SELECT 1 FROM (profiles me JOIN profiles owner ON ((owner.id = user_apps.user_id)))
               WHERE me.id = (select auth.uid()) AND me.school_id IS NOT NULL AND me.school_id = owner.school_id)))
      );
    CREATE POLICY user_apps_owner_insert ON public.user_apps AS PERMISSIVE FOR INSERT TO public
      WITH CHECK (user_id = (select auth.uid()));
    CREATE POLICY user_apps_owner_update ON public.user_apps AS PERMISSIVE FOR UPDATE TO public
      USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
    CREATE POLICY user_apps_owner_delete ON public.user_apps AS PERMISSIVE FOR DELETE TO public
      USING (user_id = (select auth.uid()));
    DROP POLICY user_apps_owner ON public.user_apps;
    DROP POLICY IF EXISTS user_apps_school_read ON public.user_apps;
  END IF;
END $$;

-- 3) Çift indeks (credit_ledger_user_created_idx aynı tanımla kalır).
DROP INDEX IF EXISTS public.ledger_user_idx;

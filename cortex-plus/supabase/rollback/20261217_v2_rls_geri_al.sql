-- V2 geri alma (göç değil; yalnız gerekirse SQL ekranında elle). 20261217150000_v2_rls_hizlandirma.sql'in
-- yedek tablosundaki (public.rls_policy_backup_v2) özgün tanımları geri yazar, birleştirmede açılan yeni politikaları
-- kaldırır, ledger_user_idx'i yeniden kurar. Hiçbir veri silmez. İki kez çalıştırmak aynı sonucu verir.

DROP POLICY IF EXISTS class_teacher_insert ON public.classrooms;
DROP POLICY IF EXISTS class_teacher_update ON public.classrooms;
DROP POLICY IF EXISTS class_teacher_delete ON public.classrooms;
DROP POLICY IF EXISTS psl_select ON public.parent_student_links;
DROP POLICY IF EXISTS psl_update ON public.parent_student_links;
DROP POLICY IF EXISTS psl_parent_insert ON public.parent_student_links;
DROP POLICY IF EXISTS psl_parent_delete ON public.parent_student_links;
DROP POLICY IF EXISTS plans_select ON public.plans;
DROP POLICY IF EXISTS plans_public_anon ON public.plans;
DROP POLICY IF EXISTS user_apps_select ON public.user_apps;
DROP POLICY IF EXISTS user_apps_owner_insert ON public.user_apps;
DROP POLICY IF EXISTS user_apps_owner_update ON public.user_apps;
DROP POLICY IF EXISTS user_apps_owner_delete ON public.user_apps;

DO $$
DECLARE
  r record;
  stmt text;
  role_list text;
BEGIN
  FOR r IN SELECT * FROM public.rls_policy_backup_v2 LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = r.tablename) THEN
      CONTINUE;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = r.tablename AND policyname = r.policyname) THEN
      stmt := format('ALTER POLICY %I ON public.%I', r.policyname, r.tablename);
      IF r.qual IS NOT NULL THEN stmt := stmt || ' USING (' || r.qual || ')'; END IF;
      IF r.with_check IS NOT NULL THEN stmt := stmt || ' WITH CHECK (' || r.with_check || ')'; END IF;
      IF r.qual IS NOT NULL OR r.with_check IS NOT NULL THEN EXECUTE stmt; END IF;
    ELSE
      SELECT string_agg(CASE WHEN role = 'public' THEN 'public' ELSE quote_ident(role) END, ', ')
        INTO role_list FROM unnest(r.roles) AS role;
      stmt := format('CREATE POLICY %I ON public.%I AS %s FOR %s TO %s', r.policyname, r.tablename, r.permissive, r.cmd, role_list);
      IF r.qual IS NOT NULL THEN stmt := stmt || ' USING (' || r.qual || ')'; END IF;
      IF r.with_check IS NOT NULL THEN stmt := stmt || ' WITH CHECK (' || r.with_check || ')'; END IF;
      EXECUTE stmt;
    END IF;
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS ledger_user_idx ON public.credit_ledger USING btree (user_id, created_at DESC);

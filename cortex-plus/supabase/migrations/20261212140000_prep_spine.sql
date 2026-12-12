-- Hazırlık Motoru Aşama 3 (12 Aralık 2026): Ders Omurgası ve Öğretim Hafızası (gölge mod). YALNIZ EKLER: iki yeni tablo;
-- var olan tablo, sütun ve işleve dokunulmaz. İki kez çalıştırmak zararsız.
--
-- Ürün sahibi "uygula" deyince uygulanır; aynı oturumda kayıt satırı:
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261212140000', 'prep_spine') on conflict (version) do nothing;
--
-- YAYIN SIRASI: kod göçsüz de çalışır. Bayrak (`prep_spine_shadow`) kapalıyken hiçbir şey yazılmaz; açıkken tablo
-- yoksa omurga işi "dead" olmadan sessizce biter (hata günlüğe), hafıza yazımı atlanır. Bu aşamada hiçbir üretici okumaz.
--
-- Erişim: satır güvenliği açık; öğrenci yalnız KENDİ satırını okur (yazamaz). Yazma yalnız sunucu anahtarıyla.

CREATE TABLE IF NOT EXISTS public.prep_lesson_spine (
  prep_id uuid PRIMARY KEY REFERENCES public.exam_preps (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready', 'failed')),
  spine jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS prep_lesson_spine_user_idx ON public.prep_lesson_spine (user_id);

CREATE TABLE IF NOT EXISTS public.prep_teaching_memory (
  prep_id uuid PRIMARY KEY REFERENCES public.exam_preps (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  memory jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS prep_teaching_memory_user_idx ON public.prep_teaching_memory (user_id);

ALTER TABLE public.prep_lesson_spine ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prep_teaching_memory ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.prep_lesson_spine FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.prep_teaching_memory FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.prep_lesson_spine TO authenticated;
GRANT SELECT ON public.prep_teaching_memory TO authenticated;
GRANT ALL ON public.prep_lesson_spine TO service_role;
GRANT ALL ON public.prep_teaching_memory TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'prep_lesson_spine' AND policyname = 'prep_lesson_spine_owner_read') THEN
    CREATE POLICY prep_lesson_spine_owner_read ON public.prep_lesson_spine FOR SELECT TO authenticated USING (user_id = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'prep_teaching_memory' AND policyname = 'prep_teaching_memory_owner_read') THEN
    CREATE POLICY prep_teaching_memory_owner_read ON public.prep_teaching_memory FOR SELECT TO authenticated USING (user_id = auth.uid());
  END IF;
END $$;

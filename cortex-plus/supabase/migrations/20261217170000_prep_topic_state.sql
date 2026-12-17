-- Hazırlık Motoru Aşama 6 (17 Aralık 2026): tek hazırlık puanı, gölge mod. YALNIZ EKLER: bir yeni tablo; var olan
-- tablo, sütun ve işleve dokunulmaz. İki kez çalıştırmak zararsız.
--
-- Ürün sahibi "uygula" deyince uygulanır; aynı oturumda kayıt satırı:
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261217170000', 'prep_topic_state') on conflict (version) do nothing;
--
-- YAYIN SIRASI: kod göçsüz de çalışır. Bayrak (`prep_engine_state`) kapalıyken hiçbir şey yazılmaz; açıkken tablo
-- yoksa yazım sessizce atlanır (uyarı günlüğe), günlük rapor tablo yoksa susar. Bu aşamada hiçbir ekran okumaz.
--
-- Erişim: satır güvenliği açık; öğrenci yalnız KENDİ satırını okur (yazamaz). Yazma yalnız sunucu anahtarıyla.
-- Hesap silinince ve hazırlık silinince satırlar gider (CASCADE + hesap silme işçisi).

CREATE TABLE IF NOT EXISTS public.prep_topic_state (
  prep_id uuid NOT NULL REFERENCES public.exam_preps (id) ON DELETE CASCADE,
  topic_id uuid NOT NULL REFERENCES public.exam_prep_topics (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  version smallint NOT NULL DEFAULT 1,
  score smallint NOT NULL CHECK (score BETWEEN 0 AND 100),
  status text NOT NULL CHECK (status IN ('not_started', 'studying', 'ready')),
  accuracy smallint NOT NULL DEFAULT 0 CHECK (accuracy BETWEEN 0 AND 100),
  evidence_count integer NOT NULL DEFAULT 0,
  open_weak_spots jsonb NOT NULL DEFAULT '[]'::jsonb,
  open_weak_spot_count integer NOT NULL DEFAULT 0,
  -- Gölge karşılaştırma: aynı anda ekrandaki eski ölçü (konu hâkimiyeti yüzdesi ve "Öğrendin" rozeti).
  legacy_pct smallint CHECK (legacy_pct IS NULL OR legacy_pct BETWEEN 0 AND 100),
  legacy_ready boolean,
  computed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (prep_id, topic_id)
);
CREATE INDEX IF NOT EXISTS prep_topic_state_user_idx ON public.prep_topic_state (user_id);
CREATE INDEX IF NOT EXISTS prep_topic_state_computed_idx ON public.prep_topic_state (computed_at DESC);

ALTER TABLE public.prep_topic_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.prep_topic_state FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.prep_topic_state TO authenticated;
GRANT ALL ON public.prep_topic_state TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'prep_topic_state' AND policyname = 'prep_topic_state_owner_read') THEN
    CREATE POLICY prep_topic_state_owner_read ON public.prep_topic_state FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
  END IF;
END $$;

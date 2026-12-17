-- Hazırlık Motoru Aşama 7 (17 Aralık 2026): sıradaki adım kararı (gölge mod) ve 19 Kasım denetiminin iki açık maddesi.
-- YALNIZ EKLER ve iki işlevi aynı imzayla yeniden tanımlar; veri silmez. İki kez çalıştırmak zararsız.
--
-- Ürün sahibi "uygula" deyince uygulanır; aynı oturumda kayıt satırı:
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261217180000', 'prep_decisions') on conflict (version) do nothing;
--
-- YAYIN SIRASI: kod göçsüz de çalışır. Bayrak (`prep_engine_decide`) kapalıyken karar yazılmaz; açıkken tablo yoksa
-- yazım sessizce atlanır. Yanlış sayacı işlevleri yoksa kod eski güncellemeye düşer.

-- 1) Kararlar. Hiçbir ekran okumaz (gölge mod); günlük rapor kural dağılımını ve bugünkü yolla uyuşmayı sayar.
CREATE TABLE IF NOT EXISTS public.prep_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prep_id uuid NOT NULL REFERENCES public.exam_preps (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  rule text NOT NULL CHECK (rule IN ('exam_close', 'prerequisite_gap', 'reviews_due', 'low_unit', 'plan')),
  chosen_node_id uuid REFERENCES public.exam_prep_nodes (id) ON DELETE SET NULL,
  chosen_kind text NOT NULL,
  topic_id uuid REFERENCES public.exam_prep_topics (id) ON DELETE SET NULL,
  legacy_node_id uuid REFERENCES public.exam_prep_nodes (id) ON DELETE SET NULL,
  reason_text text NOT NULL CHECK (char_length(reason_text) <= 400),
  shadow boolean NOT NULL DEFAULT true,
  trigger text NOT NULL DEFAULT 'complete' CHECK (trigger IN ('complete', 'mock')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS prep_decisions_prep_idx ON public.prep_decisions (prep_id, created_at DESC);
CREATE INDEX IF NOT EXISTS prep_decisions_user_idx ON public.prep_decisions (user_id);
CREATE INDEX IF NOT EXISTS prep_decisions_created_idx ON public.prep_decisions (created_at DESC);

ALTER TABLE public.prep_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.prep_decisions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.prep_decisions TO authenticated;
GRANT ALL ON public.prep_decisions TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'prep_decisions' AND policyname = 'prep_decisions_owner_read') THEN
    CREATE POLICY prep_decisions_owner_read ON public.prep_decisions FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
  END IF;
END $$;

-- 2) Yol eklemesi hazırlığı kilitler (19 Kasım denetimi): aynı hazırlığa aynı anda iki ekleme (ya da ekleme ile
--    tamamlama) sıra numaralarını karıştırmasın. `complete_exam_prep_node` aynı satırı kilitliyor; ikisi sıraya girer.
CREATE OR REPLACE FUNCTION public.exam_path_insert_after(
  p_prep_id uuid,
  p_after_sort integer,
  p_kind text,
  p_title text,
  p_day_index integer,
  p_session_meta jsonb
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM 1 FROM public.exam_preps WHERE id = p_prep_id FOR UPDATE;

  UPDATE public.exam_prep_nodes
     SET sort_order = sort_order + 1
   WHERE exam_prep_id = p_prep_id
     AND sort_order > p_after_sort;

  INSERT INTO public.exam_prep_nodes (exam_prep_id, kind, title, day_index, sort_order, status, session_meta)
  VALUES (p_prep_id, p_kind, p_title, GREATEST(1, p_day_index), p_after_sort + 1, 'locked', COALESCE(p_session_meta, '{}'::jsonb))
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.exam_path_insert_after(uuid, integer, text, text, integer, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.exam_path_insert_after(uuid, integer, text, text, integer, jsonb) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.exam_path_insert_after(uuid, integer, text, text, integer, jsonb) TO service_role;

-- 3) Yanlışlar Defteri sayaçları tek SQL ifadesiyle artar (19 Kasım denetimi: oku-değiştir-yaz aynı anda iki
--    cevapta bir artışı kaybediyordu). Çağıranın yetkisiyle çalışır: öğrencinin oturumunda RLS yalnız kendi satırını
--    güncelletir; sunucu anahtarıyla (öğretmen sohbeti) kullanıcı kimliği süzgeci sınırlar.
CREATE OR REPLACE FUNCTION public.bump_mistake_wrong_count(p_entry_id uuid, p_user_id uuid)
RETURNS integer
LANGUAGE sql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  UPDATE public.mistake_entries
     SET wrong_count = wrong_count + 1, correct_streak = 0, mastered_at = NULL
   WHERE id = p_entry_id AND user_id = p_user_id
  RETURNING wrong_count;
$$;
REVOKE ALL ON FUNCTION public.bump_mistake_wrong_count(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bump_mistake_wrong_count(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.record_mistake_review(
  p_entry_id uuid,
  p_user_id uuid,
  p_correct boolean,
  p_mastery_streak integer,
  p_now timestamptz
) RETURNS TABLE (correct_streak integer, review_count integer, wrong_count integer, mastered_at timestamptz)
LANGUAGE sql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  UPDATE public.mistake_entries AS m
     SET correct_streak = CASE WHEN p_correct THEN m.correct_streak + 1 ELSE 0 END,
         review_count = m.review_count + 1,
         wrong_count = m.wrong_count + CASE WHEN p_correct THEN 0 ELSE 1 END,
         mastered_at = CASE WHEN p_correct AND m.correct_streak + 1 >= p_mastery_streak THEN p_now ELSE NULL END,
         last_reviewed_at = p_now
   WHERE m.id = p_entry_id AND m.user_id = p_user_id
  RETURNING m.correct_streak, m.review_count, m.wrong_count, m.mastered_at;
$$;
REVOKE ALL ON FUNCTION public.record_mistake_review(uuid, uuid, boolean, integer, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_mistake_review(uuid, uuid, boolean, integer, timestamptz) TO authenticated, service_role;

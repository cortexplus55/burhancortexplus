-- Sıralı ders yolu: "Aç ({X} Kredi) / Atla (0 Kredi)" (3 Aralık 2026, Burhan'ın Merkezi Kredi kararı).
--
-- Yolda yalnız ETKİN adım (sırayla ilk bitmemiş ve atlanmamış adım) açılır ya da atlanır; ilerideki adımlar kilitli
-- kalır ve önceki adım Aç ya da Atla ile geçilince açılır. "Öğrenci kendi düğümünü açar" (27 Ekim 2026) ve yolda ileri
-- adım açan "Başka Bir Konu veya Etkinlik Seç" bilerek kalktı: ileri atlama yok.
--
-- 1) exam_prep_nodes.status'a 'skipped' ve skipped_at sütunu. Atlanan adım tamamlanmış SAYILMAZ (Tamamlama paydası ve
--    hazırlık skoru 'done'a bakar), hâkimiyette tamamlanmamıştır; öğrenci onu sonradan `Aç ({X} Kredi)` ile açabilir.
-- 2) skip_exam_prep_node: yalnız service_role; sahiplik; yalnız etkin adım atlanır; kredi düşmez; sıradaki kilitli adımı
--    tamamlamanın kuralıyla ("sıradaki = ilk kilitli") açar; aynı adımı ikinci kez atlamak hiçbir şeyi değiştirmez.
-- 3) complete_exam_prep_node yeni gövde: atlanan adım "önünde bitmemiş adım" sayılmaz; sıradaki adım yalnız yolda
--    başka geçilmemiş açık adım yoksa açılır (sonradan açılan atlanmış adımı bitirmek etkin adımın önüne adım açmaz).
--    Paket bazlı özellik kilidi kalktığı için (Merkezi Kredi, aynı gün) ücretsiz hesabın Plus adımı istisnası da
--    (20261024130000) kalktı: kredisi yetmeyen öğrenci adımı 0 Kredi ile atlar.
--
-- Yalnız ekler ve aynı imzayla yeniden tanımlar; satır silinmez. Durum kısıtı geniş kümeyle yeniden kurulur (dar
-- kısıt düşürülüp 'skipped'li kısıt eklenir; mevcut satırlar doğrulanır, doğrulama düşerse kısıt NOT VALID kalır).
-- İki kez çalışınca aynı sonuç.
--
-- Yayın sırası: ÖNCE bu göç, sonra kod (yeni kod 'skipped' yazar ve skip_exam_prep_node'u çağırır; eski kod bu göçten
-- sonra da çalışır: 'skipped' satırı yoksa davranış aynı).
--
-- Kayıt satırı aynı çalıştırmada, sona:
--   insert into supabase_migrations.schema_migrations (version, name) values ('20261203121000', 'ders_yolu_atla')
--     on conflict (version) do nothing;
-- Doğrulama:
--   select pg_get_constraintdef(oid) from pg_constraint where conname = 'exam_prep_nodes_status_check';
--   select to_regprocedure('public.skip_exam_prep_node(uuid,uuid,uuid)') is not null as atla_var;
--   select status, count(*) from public.exam_prep_nodes group by status order by status;

-- 1) Durum: 'skipped' + skipped_at ------------------------------------------------------------------------------------
ALTER TABLE public.exam_prep_nodes
  ADD COLUMN IF NOT EXISTS skipped_at timestamptz;

DO $$
DECLARE
  v_name text;
BEGIN
  FOR v_name IN
    SELECT c.conname FROM pg_constraint c
     WHERE c.conrelid = 'public.exam_prep_nodes'::regclass
       AND c.contype = 'c'
       AND pg_get_constraintdef(c.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.exam_prep_nodes DROP CONSTRAINT %I', v_name);
  END LOOP;
  ALTER TABLE public.exam_prep_nodes
    ADD CONSTRAINT exam_prep_nodes_status_check
    CHECK (status IN ('locked', 'ready', 'done', 'skipped')) NOT VALID;
  BEGIN
    ALTER TABLE public.exam_prep_nodes VALIDATE CONSTRAINT exam_prep_nodes_status_check;
  EXCEPTION WHEN others THEN
    RAISE NOTICE 'exam_prep_nodes_status_check NOT VALID kaldı: %', SQLERRM;
  END;
END $$;

-- 2) Atla (0 Kredi) --------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.skip_exam_prep_node(p_user_id uuid, p_prep_id uuid, p_node_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_node public.exam_prep_nodes%ROWTYPE;
  v_active uuid;
  v_next uuid;
  v_next_status text;
BEGIN
  PERFORM 1 FROM public.exam_preps WHERE id = p_prep_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'prep_not_found'; END IF;
  SELECT * INTO v_node FROM public.exam_prep_nodes
    WHERE id = p_node_id AND exam_prep_id = p_prep_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'node_not_found'; END IF;

  IF v_node.status <> 'skipped' THEN
    -- Yalnız etkin adım: sırayla ilk geçilmemiş (bitmemiş ve atlanmamış) adım.
    SELECT id INTO v_active FROM public.exam_prep_nodes
      WHERE exam_prep_id = p_prep_id AND status NOT IN ('done', 'skipped')
      ORDER BY sort_order, id LIMIT 1;
    IF v_active IS DISTINCT FROM p_node_id THEN RAISE EXCEPTION 'node_not_active'; END IF;
    UPDATE public.exam_prep_nodes SET status = 'skipped', skipped_at = now() WHERE id = p_node_id;
  END IF;

  -- Sıradaki: bu adımdan sonraki ilk geçilmemiş adım; kilitliyse açılır (tamamlamanın kuralı).
  SELECT id, status INTO v_next, v_next_status FROM public.exam_prep_nodes
    WHERE exam_prep_id = p_prep_id AND sort_order > v_node.sort_order AND status NOT IN ('done', 'skipped')
    ORDER BY sort_order, id LIMIT 1;
  IF v_next IS NOT NULL AND v_next_status = 'locked' THEN
    UPDATE public.exam_prep_nodes SET status = 'ready' WHERE id = v_next AND status = 'locked';
  END IF;
  RETURN jsonb_build_object('skipped', true, 'nextId', v_next, 'creditsCharged', 0);
END;
$$;

REVOKE ALL ON FUNCTION public.skip_exam_prep_node(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.skip_exam_prep_node(uuid, uuid, uuid) TO service_role;

-- 3) Tamamlama: atlanan adım geçilmiş sayılır, sıradaki adım yalnız etkin adım bitince açılır ------------------------
CREATE OR REPLACE FUNCTION public.complete_exam_prep_node(
  p_user_id uuid, p_prep_id uuid, p_node_id uuid, p_attempt_id uuid,
  p_score integer, p_total integer, p_answers jsonb
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_node public.exam_prep_nodes%ROWTYPE;
  v_attempt public.exam_prep_node_attempts%ROWTYPE;
  v_next uuid;
  v_next_status text;
  v_behind boolean;
BEGIN
  PERFORM 1 FROM public.exam_preps WHERE id = p_prep_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'prep_not_found'; END IF;
  SELECT * INTO v_node FROM public.exam_prep_nodes
    WHERE id = p_node_id AND exam_prep_id = p_prep_id FOR UPDATE;
  IF NOT FOUND OR v_node.status = 'locked' THEN RAISE EXCEPTION 'node_not_ready'; END IF;
  SELECT * INTO v_attempt FROM public.exam_prep_node_attempts
    WHERE id = p_attempt_id AND node_id = p_node_id
      AND exam_prep_id = p_prep_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'active_attempt_required'; END IF;

  IF v_attempt.status = 'active' THEN
    IF p_score IS NULL OR p_total IS NULL OR p_total < 1 OR p_score < 0 OR p_score > p_total THEN
      RAISE EXCEPTION 'invalid_score';
    END IF;
    UPDATE public.exam_prep_node_attempts
      SET status = 'completed', score = p_score, total = p_total, answers = p_answers
      WHERE id = p_attempt_id;
    UPDATE public.exam_prep_nodes SET status = 'done' WHERE id = p_node_id;
    -- Önünde geçilmemiş adım varsa (eski "kendi düğümünü aç" kaydı) sonraki açılmaz. Atlanan adım geçilmiş sayılır.
    SELECT EXISTS (
      SELECT 1 FROM public.exam_prep_nodes
      WHERE exam_prep_id = p_prep_id AND sort_order < v_node.sort_order AND status NOT IN ('done', 'skipped')
    ) INTO v_behind;
    IF NOT v_behind THEN
      -- Sıradaki = bu adımdan sonraki ilk geçilmemiş adım. Açıksa (etkin adım zaten orada: sonradan açılan atlanmış
      -- adım bitti) hiçbir şey açılmaz; kilitliyse açılır.
      SELECT id, status INTO v_next, v_next_status FROM public.exam_prep_nodes
        WHERE exam_prep_id = p_prep_id AND sort_order > v_node.sort_order AND status NOT IN ('done', 'skipped')
        ORDER BY sort_order, id LIMIT 1;
      IF v_next IS NOT NULL AND v_next_status = 'locked' THEN
        UPDATE public.exam_prep_nodes SET status = 'ready' WHERE id = v_next AND status = 'locked';
      END IF;
    END IF;
    UPDATE public.exam_preps SET readiness_score = (
      SELECT round(100.0 * sum(CASE WHEN status = 'done' THEN weight ELSE 0 END) / nullif(sum(weight), 0))
      FROM (SELECT status, CASE kind
        WHEN 'written_exam' THEN 4 WHEN 'oral' THEN 3
        WHEN 'quiz' THEN 2 WHEN 'qa' THEN 2 WHEN 'true_false' THEN 2
        WHEN 'gaps' THEN 2 WHEN 'focused' THEN 2 WHEN 'final_check' THEN 2
        ELSE 1 END AS weight
        FROM public.exam_prep_nodes WHERE exam_prep_id = p_prep_id) weighted
    ) WHERE id = p_prep_id;
  END IF;
  -- Dönen sıradaki: yoldaki etkin adım (bu adımdan sonraki ilk geçilmemiş adım).
  SELECT id INTO v_next FROM public.exam_prep_nodes
    WHERE exam_prep_id = p_prep_id AND sort_order > v_node.sort_order AND status NOT IN ('done', 'skipped')
    ORDER BY sort_order, id LIMIT 1;
  SELECT * INTO v_attempt FROM public.exam_prep_node_attempts WHERE id = p_attempt_id;
  RETURN jsonb_build_object('score', v_attempt.score, 'total', v_attempt.total, 'nextId', v_next);
END;
$$;

REVOKE ALL ON FUNCTION public.complete_exam_prep_node(uuid, uuid, uuid, uuid, integer, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_exam_prep_node(uuid, uuid, uuid, uuid, integer, integer, jsonb) TO service_role;

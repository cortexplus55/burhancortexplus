-- Hazırlık Motoru Aşama 2 (12 Aralık 2026): kalıcı adım anahtarı. YALNIZ EKLER: yeni boş sütun, yeni tablo, yeni işlev;
-- var olan işlev (`replace_exam_prep_schedule`) ve satırlar değişmez. İki kez çalıştırmak zararsız.
--
-- Ürün sahibi "uygula" deyince uygulanır; aynı oturumda kayıt satırı:
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261212130000', 'step_keys') on conflict (version) do nothing;
--
-- YAYIN SIRASI: kod göçsüz de çalışır. Bayrak (`prep_engine_step_keys`) kapalıyken yeniden planlama bugünkü
-- `replace_exam_prep_schedule` ile yapılır; açıkken işlev yoksa yine ona düşer. Mevcut düğümlerin anahtarı
-- `scripts/backfill-step-keys.ts` ile doldurulur (yalnız boş olanlar; eşleşme anahtar sütununa bağlı değil).

-- Adımın tarihten bağımsız iş anahtarı (`sessionWorkKey`): "<konu>:<rol>:<tür>:<ders parçası>[:v<varyant>]".
ALTER TABLE public.exam_prep_nodes ADD COLUMN IF NOT EXISTS step_key text;
CREATE INDEX IF NOT EXISTS exam_prep_nodes_step_key_idx ON public.exam_prep_nodes (exam_prep_id, step_key)
  WHERE step_key IS NOT NULL;

-- Yeniden planlamada plandan düşen bitmemiş (başlanmamış) adımlar silinmek yerine buraya kopyalanır.
CREATE TABLE IF NOT EXISTS public.exam_prep_nodes_archive (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id uuid NOT NULL,
  exam_prep_id uuid NOT NULL REFERENCES public.exam_preps (id) ON DELETE CASCADE,
  step_key text,
  node jsonb NOT NULL,
  reason text NOT NULL DEFAULT 'reschedule',
  archived_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exam_prep_nodes_archive_prep_idx ON public.exam_prep_nodes_archive (exam_prep_id, archived_at DESC);

ALTER TABLE public.exam_prep_nodes_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.exam_prep_nodes_archive FROM PUBLIC;
REVOKE ALL ON public.exam_prep_nodes_archive FROM anon, authenticated;
GRANT ALL ON public.exam_prep_nodes_archive TO service_role;

-- `replace_exam_prep_schedule` ile aynı denetimler (bayat takvim/düğüm, başlanmış düğüm korunur). Fark:
-- * p_nodes öğesi `reuse_id` taşıyorsa o bekleyen düğüm YERİNDE güncellenir (kimliği, dolayısıyla ona bağlı kayıtlar
--   korunur); taşımıyorsa yeni düğüm eklenir. Her öğenin `step_key`'i sütuna yazılır.
-- * Korunmayan ve yeniden kullanılmayan bitmemiş düğümler silinmeden önce arşive kopyalanır.
-- Kilit sırası bugünkü kuralla: korunan düğümlerde "ready" yoksa ilk yazılan adım "ready", gerisi "locked".
CREATE OR REPLACE FUNCTION public.upsert_exam_prep_schedule(
  p_user_id uuid, p_prep_id uuid, p_expected_schedule jsonb,
  p_expected_nodes jsonb, p_preserved_ids uuid[], p_schedule jsonb,
  p_settings jsonb, p_nodes jsonb
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_schedule jsonb;
  v_snapshot jsonb;
  v_node jsonb;
  v_ready boolean;
  v_reuse uuid;
  v_used uuid[] := ARRAY[]::uuid[];
BEGIN
  SELECT schedule_v2 INTO v_schedule FROM public.exam_preps
    WHERE id = p_prep_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'prep_not_found'; END IF;
  IF v_schedule IS DISTINCT FROM p_expected_schedule THEN
    RAISE EXCEPTION 'stale_schedule';
  END IF;
  PERFORM id FROM public.exam_prep_nodes WHERE exam_prep_id = p_prep_id
    ORDER BY id FOR UPDATE;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', id, 'sort_order', sort_order, 'status', status, 'session_meta', session_meta
  ) ORDER BY id), '[]'::jsonb) INTO v_snapshot
  FROM public.exam_prep_nodes WHERE exam_prep_id = p_prep_id;
  IF v_snapshot IS DISTINCT FROM (
    SELECT COALESCE(jsonb_agg(value ORDER BY value->>'id'), '[]'::jsonb)
    FROM jsonb_array_elements(p_expected_nodes)
  ) THEN RAISE EXCEPTION 'stale_nodes'; END IF;
  IF p_preserved_ids IS NULL OR jsonb_typeof(p_nodes) <> 'array' THEN
    RAISE EXCEPTION 'invalid_schedule';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_preserved_ids) AS x(id)
    WHERE NOT EXISTS (SELECT 1 FROM public.exam_prep_nodes n
      WHERE n.id = x.id AND n.exam_prep_id = p_prep_id)) THEN
    RAISE EXCEPTION 'invalid_preserved_node';
  END IF;
  IF EXISTS (SELECT 1 FROM public.exam_prep_nodes n
    WHERE n.exam_prep_id = p_prep_id AND NOT (n.id = ANY(p_preserved_ids))
    AND (n.status IN ('done', 'skipped') OR EXISTS (SELECT 1 FROM public.exam_prep_node_attempts a WHERE a.node_id = n.id))) THEN
    RAISE EXCEPTION 'started_node_changed';
  END IF;

  UPDATE public.exam_preps SET
    exam_date = (p_settings->>'exam_date')::date,
    daily_minutes = (p_settings->>'daily_minutes')::integer,
    study_days = p_settings->'study_days',
    hard_topics_self = CASE WHEN p_settings ? 'hard_topics_self'
      THEN p_settings->'hard_topics_self' ELSE hard_topics_self END,
    learning_preferences = CASE WHEN p_settings ? 'learning_preferences'
      THEN p_settings->'learning_preferences' ELSE learning_preferences END,
    schedule_v2 = p_schedule
    WHERE id = p_prep_id;

  SELECT EXISTS (SELECT 1 FROM public.exam_prep_nodes
    WHERE exam_prep_id = p_prep_id AND id = ANY(p_preserved_ids) AND status = 'ready') INTO v_ready;

  FOR v_node IN SELECT value FROM jsonb_array_elements(p_nodes) LOOP
    v_reuse := NULLIF(v_node->>'reuse_id', '')::uuid;
    IF v_reuse IS NOT NULL THEN
      IF v_reuse = ANY(p_preserved_ids) OR v_reuse = ANY(v_used) OR NOT EXISTS (
        SELECT 1 FROM public.exam_prep_nodes WHERE id = v_reuse AND exam_prep_id = p_prep_id
      ) THEN
        RAISE EXCEPTION 'invalid_reuse_node';
      END IF;
      UPDATE public.exam_prep_nodes SET
        kind = v_node->>'kind',
        title = v_node->>'title',
        day_index = (v_node->>'day_index')::integer,
        sort_order = (v_node->>'sort_order')::integer,
        status = CASE WHEN v_ready THEN 'locked' ELSE 'ready' END,
        session_meta = v_node->'session_meta',
        step_key = NULLIF(v_node->>'step_key', '')
        WHERE id = v_reuse;
      v_used := v_used || v_reuse;
    ELSE
      INSERT INTO public.exam_prep_nodes(exam_prep_id, kind, title, day_index, sort_order, status, session_meta, step_key)
      VALUES(p_prep_id, v_node->>'kind', v_node->>'title',
        (v_node->>'day_index')::integer, (v_node->>'sort_order')::integer,
        CASE WHEN v_ready THEN 'locked' ELSE 'ready' END, v_node->'session_meta',
        NULLIF(v_node->>'step_key', ''))
      RETURNING id INTO v_reuse;
      -- Yeni düğüm de "yazılan" sayılır; aşağıdaki arşiv ve silme yalnız plandan düşen bekleyen adımlara.
      v_used := v_used || v_reuse;
    END IF;
    v_ready := true;
  END LOOP;

  INSERT INTO public.exam_prep_nodes_archive (node_id, exam_prep_id, step_key, node)
    SELECT n.id, n.exam_prep_id, n.step_key, to_jsonb(n)
    FROM public.exam_prep_nodes n
    WHERE n.exam_prep_id = p_prep_id AND NOT (n.id = ANY(p_preserved_ids)) AND NOT (n.id = ANY(v_used));
  DELETE FROM public.exam_prep_nodes WHERE exam_prep_id = p_prep_id
    AND NOT (id = ANY(p_preserved_ids)) AND NOT (id = ANY(v_used));
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.upsert_exam_prep_schedule(uuid,uuid,jsonb,jsonb,uuid[],jsonb,jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_exam_prep_schedule(uuid,uuid,jsonb,jsonb,uuid[],jsonb,jsonb,jsonb) TO service_role;

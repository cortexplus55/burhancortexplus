-- K042 · İnceleme taslağı. Çevrimdışı, yalnız hizmet rolü için gözlem.
-- n küçükken de oran yalnız betimseldir. Notlama, soru seçimi, ustalık ve
-- karantina eşiklerini değiştirmez. Geri alma: DROP VIEW public.pool_difficulty_observations;
BEGIN;
CREATE OR REPLACE VIEW public.pool_difficulty_observations
WITH (security_invoker = true) AS
WITH exposures AS (
  -- Önce TÜM başlanmış kâğıtlar. Tamamlanmayan, eski, süresiz veya geçersiz
  -- ilk karşılaşma sonrakini bağımsız yapmaz. Eşzamanlı ilkleri de sayma.
  SELECT q.id,
    count(*) OVER (PARTITION BY e.user_id, q.pool_item_id ORDER BY e.started_at NULLS FIRST
      RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS seen
  FROM public.practice_exam_questions q
  JOIN public.practice_exams e ON e.id = q.exam_id
  WHERE q.pool_item_id IS NOT NULL AND (e.started_at IS NOT NULL OR EXISTS (
    SELECT 1 FROM public.practice_exam_attempts old
    WHERE old.exam_id = e.id AND old.user_id = e.user_id AND old.completed_at IS NOT NULL
  ))
)
SELECT b.id AS pool_item_id, b.program_id, b.unit_id, b.outcome_id, b.version, b.difficulty,
  count(*) AS observed_count,
  count(*) FILTER (WHERE r.is_correct) AS correct_count,
  avg(r.is_correct::integer) AS observed_correct_rate
FROM exposures x
JOIN public.practice_exam_questions q ON q.id = x.id
JOIN public.item_bank b ON b.id = q.pool_item_id
JOIN public.practice_exams e ON e.id = q.exam_id
JOIN public.exam_preps p ON p.id = e.exam_prep_id AND p.user_id = e.user_id
JOIN public.exam_prep_topics t ON t.id = q.topic_id AND t.exam_prep_id = p.id
JOIN public.practice_exam_attempts a ON a.exam_id = e.id AND a.user_id = e.user_id
JOIN public.practice_exam_item_reviews r ON r.attempt_id = a.id AND r.question_id = q.id
WHERE x.seen = 1
  AND e.duration_minutes > 0 AND a.completed_at BETWEEN e.started_at AND e.deadline_at
  AND a.score IS NOT NULL AND NOT (q.id = ANY(coalesce(a.flagged_ids, '{}'::uuid[])))
  AND NOT EXISTS (
    SELECT 1 FROM public.practice_exam_attempts other
    WHERE other.exam_id = e.id AND other.id <> a.id AND other.completed_at IS NOT NULL
  )
  -- 'practice' hem ipuçlu çalışmada hem provada kullanılıyor. Buradan başarı
  -- çıkarmak yerine önceki yanıtı olanı ele. Provanın kendi havuz kaydı teslimden sonra gelir.
  AND NOT EXISTS (
    SELECT 1 FROM public.item_responses prior
    WHERE prior.user_id = e.user_id AND prior.item_id = b.id AND prior.created_at <= a.completed_at
  )
  AND e.blueprint->'pool' = 'true'::jsonb AND q.sort_order >= 0
  AND e.blueprint->'poolScopeV1'->q.sort_order = jsonb_build_object(
    'program', b.program_id, 'unit', b.unit_id, 'outcome', b.outcome_id,
    'version', b.version, 'topic', q.topic_id
  )
  AND b.status = 'verified' AND jsonb_typeof(b.qa->'verified_by') = 'string'
  AND nullif(btrim(b.qa->>'verified_by'), '') IS NOT NULL
  AND NOT (b.qa ?| ARRAY['voided','quarantine'])
  AND NOT EXISTS (
    SELECT 1 FROM public.question_reports report
    WHERE report.verdict IS DISTINCT FROM 'invalid'
      AND (report.question_snapshot->>'poolItemId' = b.id::text
        OR (report.source = 'mock' AND report.target_id = e.id AND report.question_ref = q.id::text))
  )
  -- Şıkların yerleri değişebilir. Kök, şık kümesi, tek doğru ve sunucudaki
  -- yanıt/inceleme birbiriyle uyuşmalı. İptal edilenlerin anahtarı boştur.
  AND q.question_type = 'mcq' AND q.difficulty = b.difficulty AND q.question_text = btrim(b.stem)
  AND q.explanation = b.explanation AND btrim(b.explanation) <> ''
  AND q.correct_answer = b.choices->>b.answer AND b.answer >= 0
  AND q.correct_answers = jsonb_build_array(q.correct_answer)
  AND q.options @> b.choices AND b.choices @> q.options
  AND CASE WHEN jsonb_typeof(q.options) = 'array' AND jsonb_typeof(b.choices) = 'array' THEN
    jsonb_array_length(q.options) >= 2 AND jsonb_array_length(q.options) = jsonb_array_length(b.choices)
    AND jsonb_array_length(q.options) = (
      SELECT count(DISTINCT lower(btrim(opt #>> '{}'))) FROM jsonb_array_elements(q.options) opt
      WHERE jsonb_typeof(opt) = 'string' AND btrim(opt #>> '{}') <> ''
    )
    ELSE false END
  AND q.options ? r.user_answer AND a.answers->(q.id::text) = to_jsonb(r.user_answer)
  AND r.is_correct = (r.user_answer = q.correct_answer)
  AND r.verdict = CASE WHEN r.is_correct THEN 'dogru' ELSE 'yanlis' END
  AND r.points_max = q.points AND r.points_earned = CASE WHEN r.is_correct THEN q.points ELSE 0 END
GROUP BY b.id;
REVOKE ALL ON public.pool_difficulty_observations FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.pool_difficulty_observations TO service_role;
COMMIT;

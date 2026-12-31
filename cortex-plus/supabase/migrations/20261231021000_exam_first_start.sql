-- K042: HTTP denetiminden sonra kesinleşen K044 iptali süreyi başlatmamalı.
-- İlk saat yazımıyla aynı işlem. Açık sınava dönüşte iptal edilen soru
-- değerlendirme dışında kalır, önceki süre ve taslak korunur.
CREATE OR REPLACE FUNCTION public.guard_first_exam_start() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  expected jsonb := OLD.blueprint->'questionCount';
  q record;
  seen integer := 0;
BEGIN
  IF expected IS NULL OR expected='null'::jsonb THEN RETURN NEW; END IF;
  -- Soru satırlarını iptal işlemiyle aynı sırada kilitle. Önce iptal
  -- tamamlanırsa PostgreSQL güncel anahtarı döndürür. Ters sırada iptal bekler.
  FOR q IN SELECT question_type,options,correct_answer,correct_answers
    FROM public.practice_exam_questions WHERE exam_id=OLD.id ORDER BY id FOR SHARE
  LOOP
    seen := seen + 1;
    IF coalesce(q.question_type,'mcq') IN ('mcq','true_false','multi_mcq')
       OR (jsonb_typeof(q.options)='array' AND q.options<>'[]'::jsonb) THEN
      IF q.question_type='multi_mcq' OR
         (nullif(btrim(q.correct_answer),'') IS NULL AND
          nullif(btrim(q.correct_answers->>0),'') IS NULL) THEN
        RAISE EXCEPTION 'incomplete_exam' USING ERRCODE='P0420';
      END IF;
    END IF;
  END LOOP;
  IF seen=0 OR expected IS DISTINCT FROM to_jsonb(seen) THEN
    RAISE EXCEPTION 'incomplete_exam' USING ERRCODE='P0420';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_first_exam_start() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS check_first_exam_start ON public.practice_exams;
CREATE TRIGGER check_first_exam_start BEFORE UPDATE OF started_at ON public.practice_exams
  FOR EACH ROW WHEN (OLD.started_at IS NULL AND NEW.started_at IS NOT NULL)
  EXECUTE FUNCTION public.guard_first_exam_start();

-- #945 doğrudan UPDATE yapar. Devralınmış denemede yalnız sürüm ve
-- sıra denetimli SECURITY DEFINER yordamları yanıt veya bitiş yazabilir.
-- Eski yazıcı öğrenciye hatayı iletmiyor. Trafiği önce boşaltmak zorunlu.
CREATE OR REPLACE FUNCTION public.guard_legacy_exam_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  target uuid := CASE WHEN TG_OP='UPDATE' THEN OLD.exam_id ELSE NEW.exam_id END;
BEGIN
  -- Yeni devir işlemindeki sınav → taslak kilit sırasını tersine bekleme.
  PERFORM 1 FROM public.practice_exams WHERE id=target FOR UPDATE NOWAIT;
  IF NOT FOUND OR NEW.exam_id IS DISTINCT FROM target
      OR EXISTS (SELECT 1 FROM public.exam_handoffs WHERE exam_id=target) THEN
    RAISE EXCEPTION 'exam_handoff_required' USING ERRCODE='P0421';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_legacy_exam_write() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS protect_exam_handoff ON public.practice_exam_attempts;
CREATE TRIGGER protect_exam_handoff
  BEFORE INSERT OR UPDATE OF answers,flagged_ids,completed_at,exam_id ON public.practice_exam_attempts
  FOR EACH ROW WHEN (current_user='service_role') EXECUTE FUNCTION public.guard_legacy_exam_write();

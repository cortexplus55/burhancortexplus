-- 9.4: Denemede tek yazıcı, değişmeyen bitiş anı ve tek sonuç.
-- Mevcut taslaklar silinmez. İlk açılışta en güncel tamamlanmamış kayıt devralınır.
CREATE TABLE IF NOT EXISTS public.exam_handoffs (
  exam_id uuid PRIMARY KEY REFERENCES public.practice_exams(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempt_id uuid NOT NULL UNIQUE REFERENCES public.practice_exam_attempts(id) ON DELETE CASCADE,
  runner_id uuid NOT NULL,
  lease uuid NOT NULL DEFAULT gen_random_uuid(),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  seq bigint NOT NULL DEFAULT 0,
  submitted_at timestamptz,
  submission uuid,
  claimed_at timestamptz
);
CREATE INDEX IF NOT EXISTS exam_handoffs_owner ON public.exam_handoffs(user_id);
ALTER TABLE public.exam_handoffs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.exam_handoffs FROM PUBLIC, anon, authenticated;
-- Eski FOR ALL sahiplik ilkeleriyle son tarih, puan veya yanıtlar doğrudan değiştirilemez.
-- Uygulamanın yazma uçları zaten kullanıcı denetiminden sonra servisle çalışır.
REVOKE INSERT, UPDATE, DELETE ON TABLE public.practice_exams, public.practice_exam_attempts,
  public.practice_exam_item_reviews, public.practice_exam_questions FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.exam_session_transition(
  p_user uuid, p_exam uuid, p_action text, p_data jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public, pg_temp AS $$
DECLARE
  e public.practice_exams%ROWTYPE;
  h public.exam_handoffs%ROWTYPE;
  d public.practice_exam_attempts%ROWTYPE;
  moment timestamptz;
  runner uuid := (p_data->>'runnerId')::uuid;
  n bigint := (p_data->>'sequence')::bigint;
  transfer boolean := false;
  receipt jsonb;
BEGIN
  SELECT * INTO e FROM public.practice_exams WHERE id=p_exam AND user_id=p_user FOR UPDATE;
  IF NOT FOUND THEN RETURN '{"code":"missing"}'; END IF;
  moment := clock_timestamp();
  IF EXISTS (SELECT 1 FROM public.practice_exam_attempts WHERE exam_id=p_exam AND user_id=p_user
             AND completed_at IS NOT NULL) THEN RETURN '{"code":"completed"}'; END IF;
  SELECT * INTO h FROM public.exam_handoffs WHERE exam_id=p_exam AND user_id=p_user FOR UPDATE;
  IF p_action='release' THEN
    -- Seçim yeniden açılamaz. Başarısız notlandırma aynı yanıtlarla tekrar denenir.
    UPDATE public.exam_handoffs SET submission=NULL, claimed_at=NULL
      WHERE exam_id=p_exam AND user_id=p_user AND submission=(p_data->>'token')::uuid;
    RETURN '{"code":"released"}';
  END IF;
  IF runner IS NULL OR p_action IS NULL OR p_action NOT IN ('start','save','claim','paper','paper_check')
    THEN RETURN '{"code":"invalid"}'; END IF;
  IF h.submission IS NOT NULL AND h.claimed_at > moment - interval '3 minutes' THEN
    RETURN '{"code":"locked"}';
  END IF;
  IF h.exam_id IS NULL THEN
    IF p_action<>'start' THEN RETURN '{"code":"restart"}'; END IF;
    UPDATE public.practice_exams SET started_at=coalesce(started_at,moment),
      deadline_at=CASE WHEN duration_minutes=0 THEN NULL ELSE
        coalesce(deadline_at,coalesce(started_at,moment)+greatest(1,coalesce(duration_minutes,40))*interval '1 minute') END
      WHERE id=p_exam AND user_id=p_user RETURNING * INTO e;
    SELECT * INTO d FROM public.practice_exam_attempts
      WHERE exam_id=p_exam AND user_id=p_user AND completed_at IS NULL ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
      INSERT INTO public.practice_exam_attempts (exam_id,user_id,answers) VALUES (p_exam,p_user,'{}') RETURNING * INTO d;
    END IF;
    INSERT INTO public.exam_handoffs(exam_id,user_id,attempt_id,runner_id)
      VALUES (p_exam,p_user,d.id,runner) RETURNING * INTO h;
  ELSIF p_action='start' AND
     (h.runner_id=runner OR h.revision=(p_data->>'challenge')::uuid) THEN
    transfer := h.runner_id<>runner OR p_data->>'challenge' IS NOT NULL;
    UPDATE public.exam_handoffs SET runner_id=runner,lease=gen_random_uuid(),revision=gen_random_uuid(),seq=0
      WHERE exam_id=p_exam RETURNING * INTO h;
  ELSIF p_action='start' OR h.runner_id<>runner OR h.lease IS DISTINCT FROM (p_data->>'lease')::uuid THEN
    RETURN jsonb_build_object('code','conflict','challenge',h.revision,'deadlineAt',e.deadline_at);
  ELSIF n IS NULL OR n<=h.seq THEN
    RETURN '{"code":"stale"}';
  END IF;

  IF p_action NOT IN ('start','claim') AND h.submitted_at IS NOT NULL THEN RETURN '{"code":"locked"}'; END IF;
  IF p_action='save' AND moment>=e.deadline_at THEN RETURN '{"code":"expired"}'; END IF;
  -- Süre dolunca yalnız sunucuda saklanan yanıtlar geçerli. Kâğıt yanıtlarını
  -- yalnız sunucudaki fotoğraf okuyucu kaydeder, geç gelen öğrenci isteği değiştiremez.
  IF p_action IN ('save','paper','claim') AND h.submitted_at IS NULL AND
      (p_action='paper' OR e.deadline_at IS NULL OR moment<e.deadline_at) THEN
    IF jsonb_typeof(p_data->'answers') IS DISTINCT FROM 'object' THEN RETURN '{"code":"invalid"}'; END IF;
    UPDATE public.practice_exam_attempts SET answers=p_data->'answers',
      flagged_ids=ARRAY(SELECT jsonb_array_elements_text(p_data->'flaggedIds')::uuid)
      WHERE id=h.attempt_id AND exam_id=p_exam AND user_id=p_user AND completed_at IS NULL RETURNING * INTO d;
  ELSE
    SELECT * INTO d FROM public.practice_exam_attempts
      WHERE id=h.attempt_id AND exam_id=p_exam AND user_id=p_user AND completed_at IS NULL;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deneme kaydı bulunamadı'; END IF;
  IF p_action IN ('save','paper','claim') THEN
    UPDATE public.exam_handoffs SET seq=n,revision=gen_random_uuid(),
      submitted_at=CASE WHEN p_action IN ('paper','claim') THEN coalesce(submitted_at,least(moment,e.deadline_at)) END,
      claimed_at=CASE WHEN p_action='claim' THEN moment END,
      submission=CASE WHEN p_action='claim' THEN gen_random_uuid() END
      WHERE exam_id=p_exam RETURNING * INTO h;
  END IF;
  receipt := jsonb_build_object('code','ok','startedAt',e.started_at,'deadlineAt',e.deadline_at,
    'duration_minutes',e.duration_minutes,'frozen',h.submitted_at IS NOT NULL);
  IF p_action='start' THEN receipt := receipt || jsonb_build_object('lease',h.lease,'adoptServer',transfer); END IF;
  IF p_action='claim' THEN receipt := receipt || jsonb_build_object('token',h.submission,'submittedAt',h.submitted_at); END IF;
  IF p_action IN ('start','claim') THEN
    receipt := receipt || jsonb_build_object('answers',d.answers,'flaggedIds',d.flagged_ids);
  END IF;
  RETURN receipt;
END $$;

CREATE OR REPLACE FUNCTION public.commit_exam_submission(
  p_user uuid,p_exam uuid,p_token uuid,p_attempt jsonb,p_reviews jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public, pg_temp AS $$
DECLARE
  h public.exam_handoffs%ROWTYPE;
  a public.practice_exam_attempts%ROWTYPE;
  num integer;
BEGIN
  PERFORM 1 FROM public.practice_exams WHERE id=p_exam AND user_id=p_user FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO h FROM public.exam_handoffs WHERE user_id=p_user AND exam_id=p_exam AND submission=p_token FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM public.practice_exam_attempts WHERE exam_id=p_exam AND user_id=p_user
                         AND completed_at IS NOT NULL) THEN RETURN NULL; END IF;
  a := jsonb_populate_record(NULL::public.practice_exam_attempts,p_attempt);
  UPDATE public.practice_exam_attempts SET score=a.score,analysis=a.analysis,completed_at=h.submitted_at,
      duration_seconds=a.duration_seconds,answers=a.answers,topic_report=a.topic_report,flagged_ids=a.flagged_ids
      WHERE id=h.attempt_id AND user_id=p_user AND exam_id=p_exam AND completed_at IS NULL;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO public.practice_exam_item_reviews
    (attempt_id,question_id,user_answer,is_correct,explanation,points_earned,points_max,verdict,feedback)
    SELECT h.attempt_id,r.question_id,r.user_answer,r.is_correct,r.explanation,r.points_earned,r.points_max,r.verdict,r.feedback
    FROM jsonb_populate_recordset(NULL::public.practice_exam_item_reviews,p_reviews) r
    JOIN public.practice_exam_questions q ON q.id=r.question_id AND q.exam_id=p_exam;
  GET DIAGNOSTICS num = ROW_COUNT;
  IF num=0 OR num<>jsonb_array_length(p_reviews) THEN RAISE EXCEPTION 'Deneme soru listesi değişti'; END IF;
  DELETE FROM public.exam_handoffs WHERE exam_id=p_exam AND user_id=p_user;
  RETURN h.attempt_id;
END $$;
REVOKE ALL ON FUNCTION public.exam_session_transition(uuid,uuid,text,jsonb),
    public.commit_exam_submission(uuid,uuid,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.exam_session_transition(uuid,uuid,text,jsonb),
    public.commit_exam_submission(uuid,uuid,uuid,jsonb,jsonb) TO service_role;

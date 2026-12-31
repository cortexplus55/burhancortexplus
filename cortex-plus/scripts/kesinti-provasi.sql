-- 10.10. Yalnız yalıtılmış testte, provaya özel geçici tablo ve ayar ile çalışır.
-- Gerçek dağıtım yapmadan, sunucuda açık ders, sınav ve tahsilatı karşılaştırır.
DO $$ BEGIN
  IF current_setting('cp.rehearsal', true) IS DISTINCT FROM 'synthetic'
     OR (SELECT count(*) FROM pg_temp.trial_learners) <> 10 THEN
    RAISE EXCEPTION 'İzole prova ortamı bulunamadı.';
  END IF;
END $$;

CREATE TEMP TABLE trial_state (
  uid uuid PRIMARY KEY, prep uuid, lesson uuid, exam uuid, runner uuid, qid uuid, reservation uuid,
  expected jsonb, until_at timestamptz
);
DO $$
DECLARE
  u uuid; p uuid; l uuid; e uuid; r uuid; q uuid; first jsonb; ans jsonb; hold uuid;
BEGIN
  FOR u IN SELECT id FROM pg_temp.trial_learners LOOP
    INSERT INTO public.exam_preps(user_id,exam_type,title) VALUES(u,'TYT','Kesinti provası') RETURNING id INTO p;
    INSERT INTO public.exam_prep_lessons(exam_prep_id,title,content_md) VALUES(p,'Oran','Üçüncü adım') RETURNING id INTO l;
    INSERT INTO public.exam_prep_sessions(exam_prep_id,user_id,lesson_id) VALUES(p,u,l);
    INSERT INTO public.practice_exams(user_id,title,duration_minutes) VALUES(u,'Bağlantı provası',20) RETURNING id INTO e;
    INSERT INTO public.practice_exam_questions(exam_id,question_text,options,correct_answer)
      VALUES(e,'2 + 3 kaçtır?', '["4","5","6"]'::jsonb,'B') RETURNING id INTO q;
    r := gen_random_uuid();
    first := public.exam_session_transition(u,e,'start',jsonb_build_object('runnerId',r));
    ans := jsonb_build_object(q::text,'B','__meta',jsonb_build_object('cursor',0,'uncertainIds',jsonb_build_array(q)));
    IF first->>'code' IS DISTINCT FROM 'ok' OR first->>'deadlineAt' IS NULL OR
       public.exam_session_transition(u,e,'save',jsonb_build_object('runnerId',r,'lease',first->>'lease',
          'sequence',1,'answers',ans,'flaggedIds',jsonb_build_array(q)))->>'code' IS DISTINCT FROM 'ok' THEN
      RAISE EXCEPTION 'Deneme kaydedilemedi.';
    END IF;
    INSERT INTO public.credit_wallets(user_id,bonus_topup_credits) VALUES(u,20)
      ON CONFLICT(user_id) DO UPDATE SET bonus_topup_credits=20, period_credits=0;
    hold := public.credit_reserve_amount(u,'QUIZ_GENERATE',4,'cp-recovery','{}'::jsonb);
    INSERT INTO pg_temp.trial_state VALUES(u,p,l,e,r,q,hold,ans,(first->>'deadlineAt')::timestamptz);
  END LOOP;
END $$;

CREATE TEMP VIEW current_trial AS
  SELECT s.uid, to_jsonb(a) session, to_jsonb(l) lesson, to_jsonb(e) exam, to_jsonb(h) handoff,
    to_jsonb(d) attempt, to_jsonb(w) wallet, to_jsonb(res) reservation,
    (SELECT jsonb_agg(to_jsonb(g) ORDER BY g.id) FROM public.credit_ledger g WHERE g.user_id=s.uid) ledger
  FROM pg_temp.trial_state s
  JOIN public.exam_prep_sessions a ON a.user_id=s.uid AND a.exam_prep_id=s.prep AND a.status='active'
  JOIN public.exam_prep_lessons l ON l.id=a.lesson_id AND l.id=s.lesson
  JOIN public.practice_exams e ON e.id=s.exam AND e.user_id=s.uid
  JOIN public.exam_handoffs h ON h.exam_id=e.id AND h.user_id=s.uid
  JOIN public.practice_exam_attempts d ON d.id=h.attempt_id AND d.user_id=s.uid AND d.completed_at IS NULL
  JOIN public.credit_wallets w ON w.user_id=s.uid AND w.bonus_topup_credits=16
  JOIN public.credit_reservations res ON res.user_id=s.uid AND res.id=s.reservation;
CREATE TEMP TABLE trial_before AS SELECT * FROM pg_temp.current_trial;

CREATE OR REPLACE FUNCTION pg_temp.confirm_trial() RETURNS integer LANGUAGE plpgsql AS $$
DECLARE s record; restored jsonb; counter integer := 0;
BEGIN
  IF (SELECT count(*) FROM pg_temp.trial_before) <> 10 OR EXISTS (
    (TABLE pg_temp.trial_before EXCEPT ALL TABLE pg_temp.current_trial)
    UNION ALL (TABLE pg_temp.current_trial EXCEPT ALL TABLE pg_temp.trial_before)
  ) THEN RAISE EXCEPTION 'Ders, sınav veya kredi verisi değişti.'; END IF;
  FOR s IN SELECT * FROM pg_temp.trial_state LOOP
    restored := public.exam_session_transition(s.uid,s.exam,'start',jsonb_build_object('runnerId',s.runner));
    IF restored->'answers' IS DISTINCT FROM s.expected OR
       restored->'flaggedIds' IS DISTINCT FROM jsonb_build_array(s.qid) OR
       (restored->>'deadlineAt')::timestamptz IS DISTINCT FROM s.until_at OR
       public.credit_reserve_amount(s.uid,'QUIZ_GENERATE',4,'cp-recovery','{}'::jsonb) IS DISTINCT FROM s.reservation THEN
      RAISE EXCEPTION 'Dönüşte durum veya tahsilat değişti.';
    END IF;
    PERFORM public.credit_refund(s.reservation);
    PERFORM public.credit_refund(s.reservation);
    IF NOT EXISTS (SELECT FROM public.credit_wallets WHERE user_id=s.uid AND bonus_topup_credits=20)
       OR NOT EXISTS (SELECT FROM public.credit_reservations WHERE id=s.reservation AND status='refunded') THEN
      RAISE EXCEPTION 'Kesintiden sonra tek iade doğrulanamadı.';
    END IF;
    counter := counter + 1;
  END LOOP;
  RETURN counter;
END $$;

-- Only on a new disposable test cluster. Real exam RPCs, synthetic questions and reviews.
INSERT INTO item_bank VALUES
  ('10000000-0000-4000-8000-000000000001','math','numbers','prime',2,'medium',
    'Aşağıdaki doğal sayılardan hangisi bir asal sayıdır?', '["2","9","4","6","8"]',0,'verified','{"verified_by":"fixture"}',
    '2 sayısının tam olarak iki pozitif böleni vardır.'),
  ('10000000-0000-4000-8000-000000000002','math','parity','even',1,'hard',
    'Aşağıdaki doğal sayılardan hangisi bir çift sayıdır?', '["2","9","3","5","7"]',0,'verified','{"verified_by":"fixture"}',
    '2, ikiye tam bölünür.');

CREATE FUNCTION sample_exam(student integer, item integer, choice text, minutes integer DEFAULT 20, variant text DEFAULT '')
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  u uuid := ('20000000-0000-4000-8000-' || lpad(student::text,12,'0'))::uuid;
  p uuid := gen_random_uuid(); t uuid := gen_random_uuid();
  e uuid := gen_random_uuid(); q uuid := gen_random_uuid();
  b item_bank%ROWTYPE;
  scope jsonb; result jsonb; token uuid;
  runner jsonb := jsonb_build_object('runnerId',gen_random_uuid());
  payload jsonb := jsonb_build_object('answers',jsonb_build_object(q::text,choice),
    'flaggedIds',CASE WHEN variant='flagged' THEN jsonb_build_array(q) ELSE '[]'::jsonb END);
  review jsonb;
BEGIN
  SELECT * INTO STRICT b FROM item_bank WHERE id=('10000000-0000-4000-8000-00000000000'||item)::uuid;
  INSERT INTO auth.users(id) VALUES (u) ON CONFLICT DO NOTHING;
  INSERT INTO profiles(id) VALUES (u) ON CONFLICT DO NOTHING;
  INSERT INTO exam_preps(id,user_id,exam_type) VALUES (p,u,'okul');
  INSERT INTO exam_prep_topics(id,exam_prep_id,label) VALUES (t,p,b.outcome_id);
  scope := jsonb_build_object('program',b.program_id,'unit',b.unit_id,'outcome',b.outcome_id,
    'version',b.version,'topic',CASE WHEN variant='wrong-scope' THEN gen_random_uuid() ELSE t END);
  INSERT INTO practice_exams(id,user_id,exam_prep_id,title,duration_minutes,blueprint)
    VALUES (e,u,p,'Matematik',minutes,jsonb_build_object('pool',true,'questionCount',1) ||
      CASE WHEN variant='legacy' OR minutes=0 THEN '{}'::jsonb ELSE jsonb_build_object('poolScopeV1',jsonb_build_array(scope)) END);
  INSERT INTO practice_exam_questions(id,exam_id,question_text,options,correct_answer,correct_answers,
    points,topic_id,difficulty,pool_item_id,explanation)
    VALUES (q,e,b.stem,(b.choices - 0)||'["2"]','2','["2"]',4,t,b.difficulty,b.id,b.explanation);
  IF variant='prior-practice' THEN
    INSERT INTO item_responses VALUES (b.id,u,'practice',clock_timestamp());
  END IF;
  IF exam_session_transition(gen_random_uuid(),e,'start',runner)->>'code' IS DISTINCT FROM 'missing'
    THEN RAISE EXCEPTION 'foreign session'; END IF;
  result := exam_session_transition(u,e,'start',runner);
  IF exam_session_transition(u,e,'save',runner||payload||jsonb_build_object('lease',result->>'lease','sequence',1))->>'code'
    IS DISTINCT FROM 'ok' THEN RAISE EXCEPTION 'draft'; END IF;
  result := exam_session_transition(u,e,'start',runner);
  IF result->'answers' IS DISTINCT FROM payload->'answers' THEN RAISE EXCEPTION 'reopen'; END IF;
  IF variant='open' THEN RETURN; END IF;
  token := (exam_session_transition(u,e,'claim',runner||payload||jsonb_build_object('lease',result->>'lease','sequence',1))->>'token')::uuid;
  review := jsonb_build_array(jsonb_build_object('question_id',q,'user_answer',choice,
    'is_correct',(choice='2')<>(variant='wrong-review'),'points_max',4,'points_earned',CASE WHEN choice='2' THEN 4 ELSE 0 END,
    'verdict',CASE WHEN choice='2' THEN 'dogru' ELSE 'yanlis' END));
  payload := payload||jsonb_build_object('score',CASE WHEN choice='2' THEN 100 ELSE 0 END,'flagged_ids',payload->'flaggedIds');
  IF commit_exam_submission(u,e,token,payload,review) IS NULL THEN RAISE EXCEPTION 'commit'; END IF;
  IF commit_exam_submission(u,e,token,payload,review) IS NOT NULL THEN RAISE EXCEPTION 'duplicate'; END IF;
  IF exam_session_transition(u,e,'start',runner)->>'code' IS DISTINCT FROM 'completed'
    THEN RAISE EXCEPTION 'new attempt'; END IF;
  -- PGlite saatinin çözünürlüğü milisaniye. Teslimden sonraki ayrı yazımı
  -- açıkça ayır. Eşit zaman belirsiz kalır ve gözleme girmemelidir.
  INSERT INTO item_responses VALUES (b.id,u,'practice',clock_timestamp()+interval '1 second');
END $$;

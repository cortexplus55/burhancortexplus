-- K044. Tahsilat ve bildirim ödülü ayrıdır. Eski kâğıtlara pay üretilmez.
BEGIN;

CREATE TABLE IF NOT EXISTS public.exam_question_charges (
  question_id uuid PRIMARY KEY REFERENCES public.practice_exam_questions(id) ON DELETE CASCADE,
  exam_id uuid NOT NULL REFERENCES public.practice_exams(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reservation_id uuid NOT NULL REFERENCES public.credit_reservations(id) ON DELETE CASCADE,
  debit_id uuid NOT NULL REFERENCES public.credit_ledger(id) ON DELETE CASCADE,
  numerator integer NOT NULL CHECK (numerator>0),
  denominator integer NOT NULL CHECK (denominator>0),
  position integer NOT NULL CHECK (position>=0 AND position<denominator),
  UNIQUE(debit_id,position)
);
CREATE TABLE IF NOT EXISTS public.question_void_audits (
  report_id uuid PRIMARY KEY, reviewer uuid, pool_item_id uuid, decision text NOT NULL,
  reason text NOT NULL, reviewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS question_void_pool ON public.question_void_audits(pool_item_id) WHERE decision='void';
CREATE TABLE IF NOT EXISTS public.question_void_settlements (
  target_id uuid NOT NULL, question_ref text NOT NULL, report_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('review','free','refunded','previous_refund')),
  refund_id uuid UNIQUE, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(target_id,question_ref),
  CHECK ((status='refunded')=(refund_id IS NOT NULL))
);
ALTER TABLE public.exam_question_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_void_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_void_settlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.exam_question_charges, public.question_void_audits, public.question_void_settlements
  FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.exam_question_charges, public.question_void_audits, public.question_void_settlements TO service_role;
CREATE UNIQUE INDEX IF NOT EXISTS exam_question_reservation_once
  ON public.practice_exams ((blueprint->'cpQuestionCharge'->>'reservationId'))
  WHERE blueprint->'cpQuestionCharge'->>'reservationId' IS NOT NULL;

-- Yalnız yeni ve yayına hazırlanmış kâğıtta, aynı kullanıcı ve kesin borç.
-- Küsurat kaybolmaz. Tam krediye bölünmeyen pay uzman mutabakatına gider.
CREATE OR REPLACE FUNCTION public.bind_exam_question_charges() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE e public.practice_exams%ROWTYPE; d uuid; n integer;
BEGIN
  SELECT * INTO e FROM public.practice_exams
    WHERE user_id=NEW.user_id AND blueprint->'cpQuestionCharge'->>'reservationId'=NEW.id::text
      AND blueprint->'cpQuestionCharge'->>'policy'='equal-v1';
  IF NOT FOUND OR NEW.amount<=0 THEN RETURN NEW; END IF;
  SELECT id INTO d FROM public.credit_ledger
    WHERE user_id=NEW.user_id AND reference_id=NEW.id AND idempotency_key=NEW.ledger_key
      AND entry_type='debit' AND action_code=NEW.action_code AND delta=-NEW.amount
      AND amount=NEW.amount AND deducted_from_period+deducted_from_bonus=NEW.amount;
  SELECT count(*) INTO n FROM public.practice_exam_questions WHERE exam_id=e.id;
  IF d IS NULL OR n=0 OR e.blueprint->>'questionCount' IS DISTINCT FROM n::text THEN RETURN NEW; END IF;
  INSERT INTO public.exam_question_charges(question_id,exam_id,user_id,reservation_id,debit_id,numerator,denominator,position)
    SELECT id,e.id,e.user_id,NEW.id,d,NEW.amount,n,row_number() OVER(ORDER BY sort_order,id)-1
      FROM public.practice_exam_questions WHERE exam_id=e.id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS exam_question_charge ON public.credit_reservations;
CREATE TRIGGER exam_question_charge AFTER UPDATE OF status ON public.credit_reservations
  FOR EACH ROW WHEN (OLD.status='pending' AND NEW.status='committed' AND NEW.action_code='PRACTICE_EXAM_GENERATE')
  EXECUTE FUNCTION public.bind_exam_question_charges();

-- Genel iade ile soru iadesi aynı cüzdan kilidini alır. Sonradan paket
-- iadesi ikinci kez yazılamaz. Önceki cüzdan güncellemesi de geri döner.
CREATE OR REPLACE FUNCTION public.check_exam_refund_total() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE original integer; returned bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.exam_question_charges WHERE debit_id=NEW.reference_id) THEN RETURN NEW; END IF;
  SELECT amount INTO STRICT original FROM public.credit_ledger
    WHERE id=NEW.reference_id AND user_id=NEW.user_id AND entry_type='debit' FOR UPDATE;
  SELECT coalesce(sum(delta),0) INTO returned FROM public.credit_ledger
    WHERE reference_id=NEW.reference_id AND user_id=NEW.user_id AND entry_type='refund';
  IF returned+NEW.delta>original THEN RAISE EXCEPTION 'exam_refund_reconciliation_required'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS exam_refund_total ON public.credit_ledger;
CREATE TRIGGER exam_refund_total BEFORE INSERT ON public.credit_ledger FOR EACH ROW
  WHEN (NEW.entry_type='refund' AND NEW.reference_id IS NOT NULL)
  EXECUTE FUNCTION public.check_exam_refund_total();

CREATE OR REPLACE FUNCTION public.settle_void_share(p_report uuid,p_exam uuid,p_question uuid,p_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c public.exam_question_charges%ROWTYPE; d public.credit_ledger%ROWTYPE;
  w public.credit_wallets%ROWTYPE; price integer; paid_period integer:=0; total integer; refund uuid;
BEGIN
  INSERT INTO public.question_void_settlements(target_id,question_ref,user_id,report_id,status)
    VALUES(p_exam,p_question::text,p_user,p_report,'review') ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;
  IF EXISTS(SELECT 1 FROM public.practice_exams WHERE id=p_exam AND user_id=p_user
    AND blueprint->'cpQuestionCharge'->>'policy'='pool-free-v1' AND blueprint->>'pool'='true') THEN
    UPDATE public.question_void_settlements SET status='free' WHERE target_id=p_exam AND question_ref=p_question::text;
    RETURN;
  END IF;
  SELECT * INTO c FROM public.exam_question_charges WHERE question_id=p_question AND exam_id=p_exam AND user_id=p_user;
  IF NOT FOUND OR c.numerator % c.denominator<>0 THEN RETURN; END IF;
  SELECT * INTO STRICT w FROM public.credit_wallets WHERE user_id=p_user FOR UPDATE;
  SELECT l.* INTO d FROM public.credit_ledger l JOIN public.credit_reservations r
    ON l.reference_id=r.id AND r.ledger_key=l.idempotency_key AND r.user_id=l.user_id
    WHERE l.id=c.debit_id AND l.user_id=p_user AND r.id=c.reservation_id AND r.status='committed'
      AND r.action_code='PRACTICE_EXAM_GENERATE' AND r.amount=c.numerator
      AND l.entry_type='debit' AND l.amount=c.numerator AND l.delta=-c.numerator;
  IF NOT FOUND THEN RETURN; END IF;
  IF EXISTS(SELECT 1 FROM public.credit_ledger WHERE user_id=p_user AND entry_type='refund'
             AND reference_id=d.id AND delta=d.amount) THEN
    UPDATE public.question_void_settlements SET status='previous_refund' WHERE target_id=p_exam AND question_ref=p_question::text;
    RETURN;
  END IF;
  price:=c.numerator/c.denominator;
  -- Orijinal kesintide önce dönem kredisi kullanıldı. Süre bittiyse merkezi iade kuralıyla ek krediye dön.
  IF w.period_expires_at>now() AND w.period_expires_at=(d.metadata->>'period_expires_at')::timestamptz THEN
    paid_period:=least(price,greatest(0,d.deducted_from_period-c.position*price));
  END IF;
  PERFORM public.credit_expire_period(p_user);
  SELECT period_credits+bonus_topup_credits INTO total FROM public.credit_wallets WHERE user_id=p_user;
  UPDATE public.credit_wallets SET period_credits=period_credits+paid_period,
    bonus_topup_credits=bonus_topup_credits+price-paid_period,updated_at=now() WHERE user_id=p_user;
  INSERT INTO public.credit_ledger(user_id,entry_type,delta,balance_before,balance_after,action_code,feature_key,
    idempotency_key,reference_id,amount,deducted_from_period,deducted_from_bonus,metadata)
    VALUES(p_user,'refund',price,total,total+price,d.action_code,d.feature_key,
      'exam-question:'||d.id||':'||p_question,d.id,price,paid_period,price-paid_period,
      jsonb_build_object('reason','question_void','report',p_report,'question',p_question,'reservation',c.reservation_id))
    RETURNING id INTO refund;
  UPDATE public.question_void_settlements SET status='refunded',refund_id=refund
    WHERE target_id=p_exam AND question_ref=p_question::text;
END $$;

-- Aynı havuz kimliğini tekrar doğrulamak ve iptalle yarışan yeni kâğıda eklemek yasak.
CREATE OR REPLACE FUNCTION public.guard_void_item() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE item uuid;
BEGIN
  IF TG_TABLE_NAME='item_bank' THEN item:=NEW.id;
  ELSE
    item:=NEW.pool_item_id;
    PERFORM 1 FROM public.item_bank WHERE id=item FOR SHARE;
  END IF;
  IF EXISTS (SELECT FROM public.question_void_audits WHERE pool_item_id=item AND decision='void') THEN
    RAISE EXCEPTION 'question_voided';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS keep_void_item_retired ON public.item_bank;
CREATE TRIGGER keep_void_item_retired BEFORE UPDATE OF status ON public.item_bank
 FOR EACH ROW WHEN (NEW.status='verified') EXECUTE FUNCTION public.guard_void_item();
DROP TRIGGER IF EXISTS exclude_void_exam_item ON public.practice_exam_questions;
CREATE TRIGGER exclude_void_exam_item BEFORE INSERT OR UPDATE OF pool_item_id ON public.practice_exam_questions
 FOR EACH ROW WHEN (NEW.pool_item_id IS NOT NULL) EXECUTE FUNCTION public.guard_void_item();

-- Aynı kimliğin sırası karıştırılmış seçenekleri eşleşir. Benzer soru kökü eşleme için yeterli değildir.
-- İptal ve teslim aynı soru satırında sıralanır. RPC'nin taslak güncellemesi
-- de P0440 ile geri döner. Böylece aynı teslim anahtarı geçerli kalır.
CREATE OR REPLACE FUNCTION public.guard_void_evidence() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE q uuid; e uuid;
BEGIN
  IF TG_TABLE_NAME='item_responses' THEN
    PERFORM 1 FROM public.item_bank WHERE id=NEW.item_id FOR SHARE;
    IF EXISTS(SELECT FROM public.question_void_audits WHERE pool_item_id=NEW.item_id AND decision='void') THEN
      RETURN NULL;
    END IF;
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME='mistake_entries' THEN
    q:=NEW.source_question_id;
  ELSE
    q:=NEW.question_id;
  END IF;
  SELECT exam_id INTO e FROM public.practice_exam_questions WHERE id=q FOR SHARE;
  IF FOUND AND EXISTS(SELECT FROM public.question_void_settlements WHERE target_id=e AND question_ref=q::text) THEN
    IF TG_TABLE_NAME='mistake_entries' THEN RETURN NULL; END IF;
    RAISE EXCEPTION USING ERRCODE='P0440',MESSAGE='question_void_conflict';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_void_evidence() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS exam_review_void_guard ON public.practice_exam_item_reviews;
CREATE TRIGGER exam_review_void_guard BEFORE INSERT ON public.practice_exam_item_reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_void_evidence();
DROP TRIGGER IF EXISTS exam_mistake_void_guard ON public.mistake_entries;
CREATE TRIGGER exam_mistake_void_guard BEFORE INSERT OR UPDATE OF mastered_at,source_question_id ON public.mistake_entries
  FOR EACH ROW WHEN (NEW.source_question_id IS NOT NULL AND NEW.mastered_at IS NULL)
  EXECUTE FUNCTION public.guard_void_evidence();
DROP TRIGGER IF EXISTS item_response_void_guard ON public.item_responses;
CREATE TRIGGER item_response_void_guard BEFORE INSERT ON public.item_responses
  FOR EACH ROW EXECUTE FUNCTION public.guard_void_evidence();

CREATE OR REPLACE FUNCTION public.question_options_key(opts jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE STRICT SET search_path=public,pg_temp AS $$
  SELECT jsonb_agg(btrim(v) ORDER BY btrim(v) COLLATE "C")
  FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(opts)='array' THEN opts ELSE '[]'::jsonb END) AS options(v)
$$;

-- Kullanıcı/İstemci hiçbir soru kimliğini, tutarı veya puanı seçemez.
-- İlk karar ya da salt bildirim sayısı genel iptal değildir.
CREATE OR REPLACE FUNCTION public.review_question_void(p_report uuid,p_reviewer uuid,p_decision text,p_reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.question_reports%ROWTYPE; item uuid; qid uuid; stem text; opts jsonb;
  copy record; a record; idx integer; score_new integer; old_decision text; question jsonb;
BEGIN
  IF p_reviewer IS NULL OR public.is_admin(p_reviewer) IS NOT TRUE OR
     coalesce(length(btrim(p_reason)),0) NOT BETWEEN 12 AND 420 OR coalesce(p_decision,'') NOT IN ('void','reject')
    THEN RAISE EXCEPTION 'independent_review_required'; END IF;
  SELECT * INTO STRICT r FROM public.question_reports WHERE id=p_report FOR UPDATE;
  IF r.user_id=p_reviewer OR r.source NOT IN ('node','mock') THEN RAISE EXCEPTION 'independent_review_required'; END IF;
  SELECT decision INTO old_decision FROM public.question_void_audits WHERE report_id=r.id;
  IF FOUND THEN
    IF old_decision<>p_decision THEN RAISE EXCEPTION 'review_conflict'; END IF;
    RETURN 'already';
  END IF;
  item:=nullif(r.question_snapshot->>'poolItemId','')::uuid;
  IF NOT ((r.verdict='pending' AND coalesce(r.issue_kind,'')='uncertain') OR
      (r.verdict='valid' AND coalesce(r.corrected->>'action','')='void' AND item IS NOT NULL)) THEN
    RAISE EXCEPTION 'review_not_pending';
  END IF;
  IF p_decision='reject' THEN
    INSERT INTO public.question_void_audits VALUES(r.id,p_reviewer,item,p_decision,btrim(p_reason),now());
    IF r.verdict='pending' THEN
      UPDATE public.question_reports SET verdict='invalid',resolved_at=now(),explanation=btrim(p_reason) WHERE id=r.id;
    ELSE
      -- Bildirenin kişisel düzeltmesini geri alma. Yalnız genel iptal önerisi kapanır.
      UPDATE public.question_reports SET corrected=corrected-'expertPending' WHERE id=r.id;
    END IF;
    RETURN 'rejected';
  END IF;
  stem:=btrim(r.question_snapshot->>'text');
  opts:=public.question_options_key(r.question_snapshot->'options');
  IF coalesce(stem,'')='' OR opts IS NULL THEN RAISE EXCEPTION 'unsupported_question'; END IF;
  IF item IS NOT NULL THEN
    PERFORM 1 FROM public.item_bank WHERE id=item AND btrim(item_bank.stem)=btrim(r.question_snapshot->>'text')
      AND public.question_options_key(choices)=opts FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'question_changed'; END IF;
  END IF;
  IF r.source='mock' THEN
    qid:=r.question_ref::uuid;
    PERFORM 1 FROM public.practice_exam_questions q JOIN public.practice_exams e ON e.id=q.exam_id
      WHERE q.id=qid AND e.id=r.target_id AND e.user_id=r.user_id AND q.pool_item_id IS NOT DISTINCT FROM item
      AND btrim(q.question_text)=stem AND public.question_options_key(q.options)=opts
      AND EXISTS(SELECT FROM public.practice_exam_attempts x WHERE x.exam_id=e.id AND x.user_id=e.user_id AND x.completed_at IS NOT NULL)
      FOR UPDATE OF q;
    IF NOT FOUND THEN RAISE EXCEPTION 'question_changed'; END IF;
  ELSE
    SELECT payload->'questions'->(r.question_ref::integer) INTO question
      FROM public.exam_prep_node_attempts WHERE id=r.target_id AND user_id=r.user_id FOR UPDATE;
    IF item IS NULL OR (question->>'poolItemId') IS DISTINCT FROM item::text OR btrim(question->>'text') IS DISTINCT FROM stem
      OR public.question_options_key(question->'options') IS DISTINCT FROM opts THEN RAISE EXCEPTION 'question_changed'; END IF;
  END IF;
  INSERT INTO public.question_void_audits VALUES(r.id,p_reviewer,item,p_decision,btrim(p_reason),now());
  IF item IS NOT NULL THEN
    UPDATE public.item_bank SET status='rejected',qa=coalesce(qa,'{}')||jsonb_build_object('voided',true)
      WHERE id=item;
  END IF;
  -- Puan, ödeme, havuz ve karar aynı işlemde. Kilit sırası tüm hesaplarda sabit.
  FOR copy IN
    SELECT q.id,q.exam_id,e.user_id FROM public.practice_exam_questions q
      JOIN public.practice_exams e ON e.id=q.exam_id
      WHERE (q.id=qid OR q.pool_item_id=item) AND btrim(q.question_text)=stem
        AND public.question_options_key(q.options)=opts ORDER BY e.user_id,e.id,q.id FOR UPDATE OF q
  LOOP
    UPDATE public.practice_exam_questions SET correct_answer=NULL, correct_answers=NULL,
      explanation=btrim(p_reason) WHERE id=copy.id;
    UPDATE public.mistake_entries SET mastered_at=coalesce(mastered_at,now())
      WHERE user_id=copy.user_id AND source_question_id=copy.id;
    FOR a IN SELECT id FROM public.practice_exam_attempts
      WHERE exam_id=copy.exam_id AND user_id=copy.user_id AND completed_at IS NOT NULL ORDER BY id FOR UPDATE
    LOOP
      UPDATE public.practice_exam_item_reviews SET is_correct=true, verdict='dogru',
        points_earned=greatest(points_earned,points_max),explanation=btrim(p_reason),
        feedback=coalesce(feedback,'{}')||jsonb_build_object('voided',true,'keyFixed',false)
        WHERE attempt_id=a.id AND question_id=copy.id;
      -- Tam inceleme yoksa eski puanı koru, eksik satırlardan yeni oran hesaplama.
      SELECT CASE WHEN count(*)=count(v.points_earned) AND count(*)=count(v.points_max)
        AND min(v.points_max)>0 THEN least(100,round(100.0*sum(v.points_earned)/sum(v.points_max))) END
        INTO score_new FROM public.practice_exam_questions q LEFT JOIN public.practice_exam_item_reviews v
          ON v.question_id=q.id AND v.attempt_id=a.id WHERE q.exam_id=copy.exam_id;
      IF score_new IS NOT NULL THEN
        UPDATE public.practice_exam_attempts SET score=score_new WHERE id=a.id AND (score IS NULL OR score<score_new);
      END IF;
    END LOOP;
    PERFORM public.settle_void_share(r.id,copy.exam_id,copy.id,copy.user_id);
  END LOOP;
  IF item IS NOT NULL THEN
    -- Yol testinde aynı kimliğin doğrulanmış kopyaları. Bir cevap için iki kez puan yok.
    FOR a IN SELECT id,user_id,answers,payload,status,total,score FROM public.exam_prep_node_attempts
      WHERE payload->>'type'='quiz' AND payload->'questions' @> jsonb_build_array(jsonb_build_object('poolItemId',item::text))
        AND coalesce(payload->>'building','false')<>'true' ORDER BY id FOR UPDATE
    LOOP
      FOR question,idx IN SELECT val,(ord-1)::integer FROM jsonb_array_elements(a.payload->'questions')
        WITH ORDINALITY t(val,ord) WHERE val->>'poolItemId'=item::text AND btrim(val->>'text')=stem
          AND public.question_options_key(val->'options')=opts
      LOOP
        a.payload:=jsonb_set(a.payload,ARRAY['questions',idx::text],question||jsonb_build_object('voided',true,'voidNote',btrim(p_reason)));
        UPDATE public.mistake_entries SET mastered_at=coalesce(mastered_at,now())
          WHERE user_id=a.user_id AND source_ref=a.id::text||':q:'||idx;
        INSERT INTO public.question_void_settlements(target_id,question_ref,report_id,user_id,status)
          VALUES(a.id,idx::text,r.id,a.user_id,'review') ON CONFLICT DO NOTHING;
      END LOOP;
      score_new:=a.score;
      IF a.status='completed' AND a.total=jsonb_array_length(a.payload->'questions') THEN
        SELECT greatest(a.score,count(*)::integer) INTO score_new FROM jsonb_array_elements(a.payload->'questions')
          WITH ORDINALITY t(val,ord) WHERE val->>'voided'='true' OR (
            public.question_options_key(val->'correct')=public.question_options_key(
              CASE WHEN jsonb_typeof(a.answers->((ord-1)::text))='array' THEN a.answers->((ord-1)::text)
                   ELSE jsonb_build_array(a.answers->((ord-1)::text)) END));
      END IF;
      UPDATE public.exam_prep_node_attempts SET payload=a.payload,score=score_new,updated_at=clock_timestamp()
        WHERE id=a.id AND payload IS DISTINCT FROM a.payload;
    END LOOP;
  END IF;
  UPDATE public.question_reports SET verdict='valid',corrected=jsonb_build_object('action','void'),
    explanation=btrim(p_reason),issue_kind='ambiguous',resolved_at=coalesce(resolved_at,now()),
    reward_day=CASE WHEN verdict='pending' THEN (now() AT TIME ZONE 'Europe/Istanbul')::date::text ELSE reward_day END
    WHERE id=r.id;
  RETURN 'void';
END $$;

REVOKE ALL ON FUNCTION public.bind_exam_question_charges(),public.check_exam_refund_total(),
 public.guard_void_item(),public.question_options_key(jsonb),public.settle_void_share(uuid,uuid,uuid,uuid),
 public.review_question_void(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.review_question_void(uuid,uuid,text,text) TO service_role;
COMMIT;

-- Review draft. Only the trusted grader can record an outcome. No answer, question,
-- source text, balance or score is copied. Each immutable turn is also its evidence.
-- Run in one transaction. Optional deployment is independent of the disabled reader.
CREATE TABLE IF NOT EXISTS public.lesson_practice_turns (
  attempt_id uuid NOT NULL REFERENCES public.exam_prep_node_attempts(id) ON DELETE CASCADE,
  generation_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  exam_prep_id uuid NOT NULL REFERENCES public.exam_preps(id) ON DELETE CASCADE,
  topic_id uuid NOT NULL REFERENCES public.exam_prep_topics(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  page_id uuid NOT NULL REFERENCES public.document_pages(id) ON DELETE CASCADE,
  concept_id text NOT NULL CHECK (length(concept_id) BETWEEN 2 AND 160),
  source_hash bytea NOT NULL CHECK (octet_length(source_hash) = 32),
  contract_hash bytea NOT NULL CHECK (octet_length(contract_hash) = 32),
  revision smallint NOT NULL CHECK (revision BETWEEN 1 AND 6),
  request_id uuid NOT NULL,
  request_hash bytea NOT NULL CHECK (octet_length(request_hash) = 32),
  phase text NOT NULL CHECK (phase IN ('example','apply','repair','retry','result','report')),
  answer_kind text CHECK (answer_kind IN ('apply','retry','transfer')),
  correct boolean,
  point smallint CHECK (point BETWEEN 0 AND 3),
  occurred_at timestamptz NOT NULL,
  due_at timestamptz,
  PRIMARY KEY (attempt_id, revision),
  UNIQUE (attempt_id, request_id),
  UNIQUE (attempt_id, answer_kind),
  CHECK ((answer_kind IS NULL) = (correct IS NULL)),
  CHECK ((correct IS FALSE) = (point IS NOT NULL)),
  CHECK ((phase IN ('repair','result','report')) = (answer_kind IS NOT NULL)),
  CHECK ((phase = 'result') = (due_at IS NOT NULL)),
  CHECK (due_at IS NULL OR due_at = occurred_at + interval '24 hours')
);
CREATE UNIQUE INDEX IF NOT EXISTS lesson_practice_one_result ON public.lesson_practice_turns (attempt_id) WHERE phase='result';
CREATE INDEX IF NOT EXISTS lesson_practice_user ON public.lesson_practice_turns (user_id, due_at);
CREATE INDEX IF NOT EXISTS lesson_practice_prep ON public.lesson_practice_turns (exam_prep_id);
CREATE INDEX IF NOT EXISTS lesson_practice_topic ON public.lesson_practice_turns (topic_id);
CREATE INDEX IF NOT EXISTS lesson_practice_doc ON public.lesson_practice_turns (document_id);
CREATE INDEX IF NOT EXISTS lesson_practice_page ON public.lesson_practice_turns (page_id);

ALTER TABLE public.lesson_practice_turns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_practice_turns FROM PUBLIC, anon, authenticated, service_role;
-- Same server-only model as exam_prep_review_items. DELETE is for account erasure.
GRANT SELECT, INSERT, DELETE ON public.lesson_practice_turns TO service_role;

CREATE OR REPLACE FUNCTION public.lesson_practice_turn(p_identity jsonb, p_command jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  a_id uuid := (p_identity->>'attemptId')::uuid;
  gen uuid := (p_identity->>'generationId')::uuid;
  owner_id uuid := (p_identity->>'userId')::uuid;
  prep uuid := (p_identity->>'prepId')::uuid;
  topic uuid := (p_identity->>'topicId')::uuid;
  doc uuid := (p_identity->>'documentId')::uuid;
  page_no integer := (p_identity->>'page')::integer;
  concept text := p_identity->>'conceptId';
  contract bytea := decode(p_identity->>'contractHash','hex');
  page_key uuid;
  source_key bytea;
  last_turn public.lesson_practice_turns%ROWTYPE;
  prior public.lesson_practice_turns%ROWTYPE;
  request_key uuid := (p_command->>'requestId')::uuid;
  fingerprint bytea := decode(p_command->>'hash','hex');
  answer text;
  outcome boolean;
  missed smallint;
  next_phase text;
  written timestamptz;
  turns jsonb;
BEGIN
  IF current_user <> 'service_role' THEN RAISE insufficient_privilege; END IF;
  IF length(concept) NOT BETWEEN 2 AND 160 OR concept IS NULL OR octet_length(contract) IS DISTINCT FROM 32
     OR page_no IS NULL OR page_no < 1 THEN RETURN '{"error":"not_found"}'; END IF;

  -- One serialization point even for the first write. Lock source and its owners
  -- until commit so a concurrent replan or deletion cannot change the binding.
  SELECT dp.id, sha256(convert_to(jsonb_build_array(
           a.payload->'lesson', a.content_version, dp.text_content, dp.clean_text, d.file_name
         )::text, 'UTF8'))
  INTO page_key, source_key
  FROM public.exam_prep_node_attempts a
  JOIN public.profiles u ON u.id=a.user_id AND u.deleted_at IS NULL
  JOIN public.exam_preps e ON e.id=a.exam_prep_id AND e.user_id=a.user_id
  JOIN public.exam_prep_nodes n ON n.id=a.node_id AND n.exam_prep_id=e.id
  JOIN public.exam_prep_topics t ON t.id=a.topic_id AND t.exam_prep_id=e.id
  JOIN public.documents d ON d.id=doc AND d.user_id=a.user_id
  JOIN public.document_pages dp ON dp.document_id=d.id AND dp.page_number=page_no
  WHERE a.id=a_id AND a.generation_id=gen AND a.user_id=owner_id
    AND e.id=prep AND n.id=(p_identity->>'nodeId')::uuid AND t.id=topic
    AND a.status='active' AND a.complete_request_id IS NULL AND n.kind='lesson' AND n.status='ready'
    AND (n.session_meta->>'topicId' IN (t.id::text,t.document_topic_node_id::text)
         OR (n.session_meta->>'topicId' IS NULL AND e.active_topic_id=t.id))
    AND (e.document_id=doc OR doc=ANY(e.source_document_ids))
    AND dp.extraction_ok AND coalesce(nullif(btrim(dp.clean_text),''),nullif(btrim(dp.text_content),'')) IS NOT NULL
    AND d.deleted_at IS NULL AND d.file_name=p_identity->>'file'
    AND t.source_refs @> jsonb_build_array(jsonb_build_object('documentId',doc,'pages',jsonb_build_array(page_no)))
    AND a.payload->>'type'='lesson' AND a.payload->>'building' IS DISTINCT FROM 'true'
    AND a.payload#>>'{lesson,format}'='3' AND jsonb_array_length(a.payload#>'{lesson,screens}')=2
    AND a.payload#>>'{lesson,screens,0,blocks,0,type}'='text'
    AND a.payload#>>'{lesson,screens,1,blocks,0,type}'='example'
    AND NOT EXISTS (
      SELECT FROM jsonb_array_elements(a.payload#>'{lesson,screens}') s
      WHERE s->>'concept' IS DISTINCT FROM p_identity->>'concept'
        OR (s->'source' @> jsonb_build_object('file',d.file_name,'page',page_no)) IS NOT TRUE
        OR jsonb_array_length(s->'blocks') IS DISTINCT FROM 1
    )
  FOR UPDATE OF a FOR SHARE OF u,e,n,t,d,dp;
  IF NOT FOUND THEN RETURN '{"error":"not_found"}'; END IF;

  SELECT * INTO last_turn FROM public.lesson_practice_turns WHERE attempt_id=a_id ORDER BY revision DESC LIMIT 1;
  IF FOUND AND (last_turn.generation_id, last_turn.user_id, last_turn.exam_prep_id, last_turn.topic_id,
      last_turn.document_id, last_turn.page_id, last_turn.concept_id, last_turn.source_hash, last_turn.contract_hash)
    IS DISTINCT FROM (gen,owner_id,prep,topic,doc,page_key,concept,source_key,contract)
  THEN RETURN '{"error":"conflict"}'; END IF;

  IF p_command IS NOT NULL THEN
    IF request_key IS NULL OR octet_length(fingerprint) IS DISTINCT FROM 32
      OR p_command - ARRAY['requestId','hash','revision','action','correct','point'] <> '{}'::jsonb
    THEN RETURN '{"error":"conflict"}'; END IF;
    SELECT * INTO prior FROM public.lesson_practice_turns WHERE attempt_id=a_id AND request_id=request_key;
    IF FOUND THEN
      -- Retry reads the newest checkpoint. It never inserts or moves the original deadline.
      IF prior.request_hash <> fingerprint OR prior.revision-1 IS DISTINCT FROM (p_command->>'revision')::int
        OR (p_command->>'action') IS DISTINCT FROM (CASE WHEN prior.correct IS NULL THEN 'next' ELSE 'submit' END)
      THEN RETURN '{"error":"conflict"}'; END IF;
    ELSE
      IF (p_command->>'revision')::int IS DISTINCT FROM coalesce(last_turn.revision,0)
      THEN RETURN '{"error":"conflict"}'; END IF;
      IF p_command->>'action'='next' AND NOT (p_command ?| ARRAY['correct','point']) THEN
        next_phase := CASE coalesce(last_turn.phase,'intro')
          WHEN 'intro' THEN 'example' WHEN 'example' THEN 'apply' WHEN 'repair' THEN 'retry' END;
      ELSIF p_command->>'action'='submit' AND jsonb_typeof(p_command->'correct')='boolean' THEN
        outcome := (p_command->>'correct')::boolean;
        missed := (p_command->>'point')::smallint;
        IF (outcome IS FALSE) <> (missed IS NOT NULL) OR missed NOT BETWEEN 0 AND 3
        THEN RETURN '{"error":"conflict"}'; END IF;
        IF last_turn.phase IN ('apply','retry') THEN
          answer := last_turn.phase;
          next_phase := CASE WHEN answer='apply' AND NOT outcome THEN 'repair' ELSE 'result' END;
        ELSIF last_turn.phase='result' AND transaction_timestamp() >= last_turn.due_at THEN
          answer := 'transfer';
          next_phase := 'report';
        END IF;
      END IF;
      IF next_phase IS NULL THEN RETURN '{"error":"conflict"}'; END IF;
      written := clock_timestamp();
      INSERT INTO public.lesson_practice_turns
        (attempt_id,generation_id,user_id,exam_prep_id,topic_id,document_id,page_id,concept_id,source_hash,contract_hash,
         revision,request_id,request_hash,phase,answer_kind,correct,point,occurred_at,due_at)
      VALUES (a_id,gen,owner_id,prep,topic,doc,page_key,concept,source_key,contract,
        coalesce(last_turn.revision,0)+1,request_key,fingerprint,next_phase,answer,outcome,missed,written,
        CASE WHEN next_phase='result' THEN written + interval '24 hours' END);
    END IF;
  END IF;

  SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'phase',phase,'revision',revision,'answer',answer_kind,'correct',correct,'point',point,
    'at',ceil(extract(epoch FROM occurred_at)*1000),
    'dueAt',ceil(extract(epoch FROM due_at)*1000),
    'available',transaction_timestamp() >= due_at
  )) ORDER BY revision) INTO turns FROM public.lesson_practice_turns WHERE attempt_id=a_id;
  RETURN jsonb_build_object('turns',coalesce(turns,'[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.lesson_practice_turn(jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lesson_practice_turn(jsonb,jsonb) TO service_role;

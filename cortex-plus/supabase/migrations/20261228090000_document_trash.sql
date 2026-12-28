-- The old queue is IRREVERSIBLE. A recoverable document never goes into that
-- queue until its owner confirms purge or the database clock reaches expiry.
CREATE TABLE IF NOT EXISTS public.document_trash (
  document_id uuid PRIMARY KEY REFERENCES public.documents(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  ticket uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  file_name text NOT NULL,
  part_ids uuid[] NOT NULL,
  prep_ids uuid[] NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '720 hours')
);
CREATE INDEX IF NOT EXISTS document_trash_by_owner ON public.document_trash(user_id, expires_at);
CREATE INDEX IF NOT EXISTS document_trash_due ON public.document_trash(expires_at);
ALTER TABLE public.document_trash ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.document_trash FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.document_trash TO service_role;

-- Only an explicitly selected plan with unchanged progress may be removed.
-- Existing tickets lack this evidence, so they keep every linked plan.
ALTER TABLE public.document_trash ADD COLUMN IF NOT EXISTS prep_versions jsonb NOT NULL DEFAULT '{}';

-- Called only while the matching exam_preps row is locked. Lock the exams
-- before reading their attempts too. No answers, lesson text or notes are
-- copied into the bin. A rewrite or database restore may change row versions
-- without changing content. In that case we conservatively keep the plan.
CREATE OR REPLACE FUNCTION public.document_trash_prep_version(p_prep_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  versions jsonb;
BEGIN
  PERFORM 1 FROM public.practice_exams WHERE exam_prep_id=p_prep_id ORDER BY id FOR UPDATE;
  SELECT jsonb_build_array(
    ARRAY(SELECT ROW(xmin,ctid)::text FROM public.exam_preps WHERE id=p_prep_id),
    ARRAY(SELECT ROW(xmin,ctid)::text FROM public.practice_exams WHERE exam_prep_id=p_prep_id ORDER BY id),
    ARRAY(SELECT ROW(a.xmin,a.ctid)::text FROM public.practice_exam_attempts a
      JOIN public.practice_exams e ON e.id=a.exam_id WHERE e.exam_prep_id=p_prep_id ORDER BY a.id FOR UPDATE OF a),
    ARRAY(SELECT ROW(xmin,ctid)::text FROM public.exam_prep_nodes WHERE exam_prep_id=p_prep_id ORDER BY id FOR UPDATE),
    ARRAY(SELECT ROW(xmin,ctid)::text FROM public.exam_prep_node_attempts WHERE exam_prep_id=p_prep_id ORDER BY id FOR UPDATE),
    ARRAY(SELECT ROW(xmin,ctid)::text FROM public.exam_prep_topics WHERE exam_prep_id=p_prep_id ORDER BY id FOR UPDATE),
    ARRAY(SELECT ROW(xmin,ctid)::text FROM public.exam_prep_sessions WHERE exam_prep_id=p_prep_id ORDER BY id FOR UPDATE),
    ARRAY(SELECT ROW(xmin,ctid)::text FROM public.exam_prep_review_items WHERE exam_prep_id=p_prep_id ORDER BY id FOR UPDATE),
    ARRAY(SELECT ROW(xmin,ctid)::text FROM public.exam_prep_podcasts WHERE exam_prep_id=p_prep_id ORDER BY id FOR UPDATE),
    ARRAY(SELECT ROW(xmin,ctid)::text FROM public.board_lessons WHERE exam_prep_id=p_prep_id ORDER BY id FOR UPDATE)
  ) INTO versions;
  RETURN encode(sha256(convert_to(versions::text, 'UTF8')), 'hex');
END;
$$;
REVOKE ALL ON FUNCTION public.document_trash_prep_version(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- A plan can only be removed with its own single source. Multi-source plans,
-- shared/public plans, forks and pending attachments always remain intact.
CREATE OR REPLACE FUNCTION public.document_trash_impact(p_user_id uuid, p_document_id uuid)
RETURNS TABLE(id uuid, title text, selectable boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH source AS (
    SELECT array_agg(d.id) AS ids FROM public.documents d
    WHERE d.user_id=p_user_id AND (d.id=p_document_id OR d.part_of=p_document_id)
      AND EXISTS (SELECT 1 FROM public.documents parent WHERE parent.id=p_document_id
        AND parent.user_id=p_user_id AND parent.part_of IS NULL)
  )
  SELECT p.id, coalesce(p.title, 'Adsız hazırlık'),
    coalesce(p.document_id=ANY(source.ids)
      AND p.source_document_ids <@ source.ids
      AND p.visibility='private' AND NOT p.is_public_cloneable
      AND p.share_code IS NULL AND p.forked_from IS NULL AND p.cloned_from_prep_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.exam_preps other
        WHERE other.forked_from=p.id OR other.cloned_from_prep_id=p.id)
      AND NOT EXISTS (SELECT 1 FROM public.exam_prep_pending_materials m WHERE m.prep_id=p.id), false)
  FROM public.exam_preps p CROSS JOIN source
  WHERE p.user_id=p_user_id AND (p.document_id=ANY(source.ids) OR p.source_document_ids && source.ids
    OR EXISTS (SELECT 1 FROM public.exam_prep_pending_materials m WHERE m.prep_id=p.id AND m.document_id=ANY(source.ids)))
  ORDER BY p.id;
$$;

CREATE OR REPLACE FUNCTION public.trash_document(p_user_id uuid, p_document_id uuid, p_prep_ids uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  doc public.documents%ROWTYPE;
  entry public.document_trash%ROWTYPE;
  parts uuid[];
  selected uuid[];
BEGIN
  SELECT * INTO doc FROM public.documents WHERE id=p_document_id AND user_id=p_user_id
    AND part_of IS NULL FOR UPDATE;
  IF NOT FOUND OR p_prep_ids IS NULL OR array_position(p_prep_ids,NULL) IS NOT NULL THEN RETURN NULL; END IF;
  IF doc.deleted_at IS NOT NULL THEN
    SELECT * INTO entry FROM public.document_trash WHERE document_id=doc.id AND user_id=p_user_id;
    IF FOUND AND entry.prep_ids=p_prep_ids THEN RETURN entry.ticket; END IF;
    RETURN NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM public.document_deletion_requests WHERE document_id=doc.id)
      OR EXISTS (SELECT 1 FROM public.documents WHERE part_of=doc.id AND user_id<>p_user_id) THEN RETURN NULL; END IF;

  PERFORM 1 FROM public.exam_preps WHERE user_id=p_user_id AND id=ANY(p_prep_ids) ORDER BY id FOR UPDATE;
  SELECT coalesce(array_agg(id), '{}') INTO selected FROM public.document_trash_impact(p_user_id, doc.id)
    WHERE selectable AND id=ANY(p_prep_ids);
  IF cardinality(selected)<>cardinality(p_prep_ids) THEN RETURN NULL; END IF;

  WITH changed AS (
    UPDATE public.documents SET deleted_at=now(),updated_at=now()
      WHERE part_of=doc.id AND user_id=p_user_id AND deleted_at IS NULL RETURNING id
  ) SELECT coalesce(array_agg(id), '{}') INTO parts FROM changed;
  UPDATE public.documents SET deleted_at=now(),updated_at=now() WHERE id=doc.id;
  INSERT INTO public.document_trash(document_id,user_id,file_name,part_ids,prep_ids,prep_versions)
    VALUES (doc.id,p_user_id,doc.file_name,parts,p_prep_ids,
      coalesce((SELECT jsonb_object_agg(id,public.document_trash_prep_version(id))
        FROM unnest(selected) AS plan(id)), '{}')) RETURNING * INTO entry;
  RETURN entry.ticket;
END;
$$;

-- The ticket identifies this specific trip to the bin. A stale button from
-- before a restore must never authorize a later deletion.
CREATE OR REPLACE FUNCTION public.resolve_document_trash(
  p_user_id uuid, p_document_id uuid, p_ticket uuid, p_action text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  entry public.document_trash%ROWTYPE;
  source_ids uuid[];
  selected_id uuid;
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('restore','purge','expire') THEN RETURN false; END IF;
  PERFORM 1 FROM public.documents WHERE id=p_document_id AND user_id=p_user_id
      AND deleted_at IS NOT NULL AND part_of IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO entry FROM public.document_trash WHERE document_id=p_document_id
    AND user_id=p_user_id AND ticket=p_ticket FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_action='restore' THEN
    IF entry.expires_at<=clock_timestamp() THEN RETURN false; END IF;
    UPDATE public.documents SET deleted_at=NULL,updated_at=now()
      WHERE user_id=p_user_id AND (id=p_document_id OR (part_of=p_document_id AND id=ANY(entry.part_ids)));
  ELSE
    IF p_action='expire' AND entry.expires_at>clock_timestamp() THEN RETURN false; END IF;
    IF EXISTS (SELECT 1 FROM public.documents WHERE part_of=p_document_id AND user_id<>p_user_id) THEN RETURN false; END IF;

    -- Recheck sharing at the final boundary. A formerly eligible plan may
    -- have gained a second source or become public during the grace period.
    PERFORM 1 FROM public.exam_preps WHERE user_id=p_user_id AND id=ANY(entry.prep_ids) ORDER BY id FOR UPDATE;
    FOR selected_id IN SELECT id FROM public.document_trash_impact(p_user_id,p_document_id)
      WHERE selectable AND id=ANY(entry.prep_ids)
    LOOP
      IF entry.prep_versions->>selected_id::text IS DISTINCT FROM public.document_trash_prep_version(selected_id) THEN
        CONTINUE;
      END IF;
      IF public.delete_exam_prep(selected_id,p_user_id) IS NOT TRUE THEN
        RAISE EXCEPTION 'document_prep_cleanup_failed';
      END IF;
    END LOOP;
    SELECT array_agg(id) INTO source_ids FROM public.documents
      WHERE user_id=p_user_id AND (id=p_document_id OR part_of=p_document_id);
    UPDATE public.exam_preps p SET
      document_id=CASE WHEN document_id=ANY(source_ids) THEN NULL ELSE document_id END,
      source_document_ids=ARRAY(SELECT source_id FROM unnest(p.source_document_ids) source_id
        WHERE NOT (source_id=ANY(source_ids)))
      WHERE user_id=p_user_id AND (document_id=ANY(source_ids) OR source_document_ids && source_ids);
    INSERT INTO public.document_deletion_requests(document_id,user_id) VALUES(p_document_id,p_user_id);
  END IF;
  DELETE FROM public.document_trash WHERE ticket=p_ticket;
  RETURN true;
END;
$$;

-- A prior client must never initiate the old immediate purge. The founder
-- action has its own explicit irreversible confirmation and retains all plans.
CREATE OR REPLACE FUNCTION public.soft_delete_document(p_user_id uuid,p_document_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT public.trash_document(p_user_id,p_document_id,'{}'::uuid[]) IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.soft_delete_document(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.queue_document_purge_admin(p_user_id uuid,p_document_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE token uuid;
BEGIN
  PERFORM 1 FROM public.documents WHERE id=p_document_id AND user_id=p_user_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  token := public.trash_document(p_user_id,p_document_id,'{}');
  RETURN token IS NOT NULL AND public.resolve_document_trash(p_user_id,p_document_id,token,'purge');
END;
$$;

REVOKE ALL ON FUNCTION public.document_trash_impact(uuid,uuid),
  public.trash_document(uuid,uuid,uuid[]), public.resolve_document_trash(uuid,uuid,uuid,text),
  public.queue_document_purge_admin(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.document_trash_impact(uuid,uuid),
  public.trash_document(uuid,uuid,uuid[]), public.resolve_document_trash(uuid,uuid,uuid,text),
  public.queue_document_purge_admin(uuid,uuid) TO service_role;

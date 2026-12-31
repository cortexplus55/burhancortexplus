-- K084 / 9.6. Saklama izni oturuma, izinle kaydedilmiş geçmiş hesaba ait.
-- Eski hesap tercihi yeni oturuma taşınmaz. Auth oturum kimliği dışarı çıkmaz.
ALTER TABLE public.user_device_sessions ADD COLUMN IF NOT EXISTS voice_history_consent jsonb;

CREATE OR REPLACE FUNCTION public.voice_history_policy(
  p_user uuid, p_actor uuid, p_action text, p_expected uuid, p_next jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  prior jsonb;
  changed jsonb;
BEGIN
  IF p_user IS NULL OR p_actor IS NULL OR p_action IS NULL
     OR p_action NOT IN ('read','write','erase') THEN RETURN NULL; END IF;
  -- Aynı kilidi cihaz kapatma, dersin son yazımı ve diğer sekmeler de alır.
  PERFORM pg_advisory_xact_lock(hashtext('user_device_sessions:' || p_user::text));
  SELECT coalesce(d.voice_history_consent,
    jsonb_build_object('revision',d.control_id,'transcript',false,'board',false))
    INTO prior FROM public.user_device_sessions d
    JOIN auth.sessions s ON s.id=d.session_id AND s.user_id=d.user_id
    WHERE d.user_id=p_user AND d.session_id=p_actor AND d.revoked_at IS NULL
      AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) FOR SHARE OF s;
  IF NOT FOUND OR (p_expected IS NOT NULL AND prior->>'revision' IS DISTINCT FROM p_expected::text)
    THEN RETURN NULL; END IF;
  IF p_action='read' THEN RETURN prior; END IF;
  IF p_expected IS NULL THEN RETURN NULL; END IF;
  IF p_action='write' THEN
    IF jsonb_typeof(p_next->'transcript') IS DISTINCT FROM 'boolean'
       OR jsonb_typeof(p_next->'board') IS DISTINCT FROM 'boolean' THEN RETURN NULL; END IF;
    changed := jsonb_build_object('revision',gen_random_uuid(),
      'transcript',p_next->'transcript','board',p_next->'board');
    UPDATE public.user_device_sessions SET voice_history_consent=changed
      WHERE user_id=p_user AND session_id=p_actor;
    RETURN changed;
  END IF;
  -- Başka bir cihazın eski izni, silme sonrası geciken cevabı geri getiremez.
  UPDATE public.user_device_sessions SET voice_history_consent=
    jsonb_build_object('revision',gen_random_uuid(),'transcript',false,'board',false)
    WHERE user_id=p_user AND revoked_at IS NULL;
  DELETE FROM public.messages WHERE user_id=p_user AND citations @> '[{"kind":"voice_history_v1"}]'::jsonb;
  SELECT voice_history_consent INTO changed FROM public.user_device_sessions
    WHERE user_id=p_user AND session_id=p_actor;
  RETURN changed;
END $$;
REVOKE ALL ON FUNCTION public.voice_history_policy(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.voice_history_policy(uuid,uuid,text,uuid,jsonb) TO service_role;

-- Yazılı sohbet ve aynı sohbet içindeki sesli notlar, oturum kapatıldığında
-- süresi henüz dolmamış erişim belirteci ile doğrudan da okunamamalı.
CREATE OR REPLACE FUNCTION public.lesson_session_active()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  actor text := nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id';
BEGIN
  IF actor IS NULL OR actor !~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' THEN RETURN false; END IF;
  RETURN EXISTS(SELECT 1 FROM auth.sessions s WHERE s.id=actor::uuid AND s.user_id=auth.uid()
    AND (s.not_after IS NULL OR s.not_after>statement_timestamp())
    AND NOT EXISTS (SELECT 1 FROM public.user_device_sessions d WHERE d.session_id=s.id AND d.revoked_at IS NOT NULL));
END $$;
REVOKE ALL ON FUNCTION public.lesson_session_active() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.lesson_session_active() TO authenticated;
DROP POLICY IF EXISTS active_lesson_reader ON public.conversations;
CREATE POLICY active_lesson_reader ON public.conversations AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.lesson_session_active()));
DROP POLICY IF EXISTS active_lesson_reader ON public.messages;
CREATE POLICY active_lesson_reader ON public.messages AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.lesson_session_active()));

CREATE OR REPLACE FUNCTION public.store_voice_history(
  p_user uuid, p_session uuid, p_conversation uuid, p_consent jsonb, p_title text, p_rows jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public, pg_temp AS $$
DECLARE
  permitted jsonb;
  conv uuid;
  first_id uuid := gen_random_uuid();
  item jsonb;
  counter integer := 0;
BEGIN
  IF p_user IS NULL OR p_session IS NULL OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_rows)=0 OR nullif(p_consent->>'revision','') IS NULL
     OR NOT (p_consent @> '{"transcript":true}' OR p_consent @> '{"board":true}') THEN
    RETURN NULL;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('voice_history:' || p_session::text));
  PERFORM pg_advisory_xact_lock(hashtext('user_device_sessions:' || p_user::text));
  SELECT d.voice_history_consent INTO permitted FROM public.user_device_sessions d
    JOIN auth.sessions s ON s.id=d.session_id AND s.user_id=d.user_id
    WHERE d.user_id=p_user AND d.voice_history_consent=p_consent AND d.revoked_at IS NULL
      AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) FOR SHARE OF s;
  IF permitted IS DISTINCT FROM p_consent THEN RETURN NULL; END IF;
  SELECT m.conversation_id INTO conv FROM public.voice_history_writes w
    JOIN public.messages m ON m.id=w.first_message_id AND m.user_id=w.user_id
    JOIN public.conversations c ON c.id=m.conversation_id AND c.user_id=m.user_id
    WHERE w.session_id=p_session AND w.user_id=p_user AND c.deleted_at IS NULL;
  IF FOUND THEN RETURN conv; END IF;
  IF EXISTS(SELECT 1 FROM public.voice_history_writes WHERE session_id=p_session) THEN RETURN NULL; END IF;
  IF p_conversation IS NOT NULL THEN
    SELECT id INTO conv FROM public.conversations
      WHERE id=p_conversation AND user_id=p_user AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RETURN NULL; END IF;
  ELSE
    INSERT INTO public.conversations(user_id,title) VALUES(p_user,p_title) RETURNING id INTO conv;
  END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    IF (item->>'role') IS NULL OR item->>'role' NOT IN ('user','assistant')
       OR (item->>'role'='user' AND NOT (permitted @> '{"transcript":true}'))
       OR nullif(btrim(item->>'content'),'') IS NULL
       OR jsonb_typeof(item->'citations') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Sesli ders kaydı doğrulanamadı';
    END IF;
    INSERT INTO public.messages(id,user_id,conversation_id,role,content,model,citations,created_at)
      VALUES(CASE WHEN counter=0 THEN first_id ELSE gen_random_uuid() END,p_user,conv,item->>'role',
        item->>'content',item->>'model',(item->'citations') || '[{"kind":"voice_history_v1"}]'::jsonb,
        coalesce((item->>'created_at')::timestamptz,now()));
    counter := counter+1;
  END LOOP;
  INSERT INTO public.voice_history_writes(session_id,user_id,first_message_id) VALUES(p_session,p_user,first_id);
  UPDATE public.conversations SET updated_at=now() WHERE id=conv AND user_id=p_user;
  RETURN conv;
END $$;
REVOKE ALL ON FUNCTION public.store_voice_history(uuid,uuid,uuid,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.store_voice_history(uuid,uuid,uuid,jsonb,text,jsonb) TO service_role;

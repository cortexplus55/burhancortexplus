-- 9.6: İzin revizyonu, konuşma sahipliği ve mesaj kaydı tek işlemde.
-- Yalnız başarılı kaydın tekrarlanmasını engelleyen kimlikleri tutar.
-- İlk mesaj veya hesap silindiğinde bu eşleme de silinir.
CREATE TABLE IF NOT EXISTS public.voice_history_writes (
  session_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  first_message_id uuid NOT NULL UNIQUE REFERENCES public.messages(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS voice_history_owner ON public.voice_history_writes(user_id);
ALTER TABLE public.voice_history_writes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.voice_history_writes FROM PUBLIC, anon, authenticated;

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
  -- Silme önce auth.updateUser ile izni değiştirir. Bu kilit sayesinde eşzamanlı
  -- kayıt ya değişiklikten önce biter ve silinir ya da yeni izinle reddedilir.
  SELECT raw_user_meta_data->'voice_history_v1' INTO permitted FROM auth.users WHERE id=p_user FOR SHARE;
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

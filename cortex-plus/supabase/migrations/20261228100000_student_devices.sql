-- Opaque per-device handles. Auth session IDs and user-agent strings stay server-side.
ALTER TABLE public.user_device_sessions
  ADD COLUMN IF NOT EXISTS control_id uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS student_device_handle ON public.user_device_sessions(control_id);

CREATE OR REPLACE FUNCTION public.student_devices(p_user uuid, p_actor uuid)
RETURNS TABLE(handle uuid, current_device boolean, platform text, seen_at timestamptz, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT d.control_id, d.session_id=p_actor,
    CASE WHEN d.user_agent ~* 'iphone|ipad|ios' THEN 'iPhone veya iPad'
      WHEN d.user_agent ~* 'android' THEN 'Android'
      WHEN d.user_agent ~* 'windows' THEN 'Windows'
      WHEN d.user_agent ~* 'macintosh' THEN 'Mac'
      WHEN d.user_agent ~* 'linux' THEN 'Linux' ELSE 'Tarayıcı' END,
    d.last_seen_at, s.not_after
  FROM public.user_device_sessions d JOIN auth.sessions s ON s.id=d.session_id AND s.user_id=d.user_id
  WHERE d.user_id=p_user AND d.revoked_at IS NULL AND (s.not_after IS NULL OR s.not_after>now())
    AND EXISTS (SELECT 1 FROM auth.sessions a JOIN public.user_device_sessions me
      ON me.session_id=a.id AND me.user_id=a.user_id
      WHERE a.user_id=p_user AND a.id=p_actor AND me.revoked_at IS NULL
        AND (a.not_after IS NULL OR a.not_after>now()))
  ORDER BY d.session_id=p_actor DESC, d.last_seen_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.manage_student_device(p_user uuid, p_actor uuid, p_handle uuid, p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE target uuid;
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('revoke','temporary') THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('user_device_sessions:' || p_user::text));
  SELECT session_id INTO target FROM public.user_device_sessions WHERE user_id=p_user AND control_id=p_handle
    AND revoked_at IS NULL FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.student_devices(p_user,p_actor) WHERE handle=p_handle)
    THEN RETURN false; END IF;
  IF p_action='temporary' THEN
    IF target<>p_actor THEN RETURN false; END IF;
    -- Never extend a shorter deadline, including a second click.
    UPDATE auth.sessions SET not_after=least(not_after,now()+interval '1 hour')
      WHERE user_id=p_user AND id=target;
    RETURN FOUND;
  END IF;
  IF target=p_actor THEN RETURN false; END IF;
  DELETE FROM auth.sessions WHERE id=target AND user_id=p_user;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.user_device_sessions SET revoked_at=now() WHERE user_id=p_user AND session_id=target;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.student_devices(uuid,uuid),
  public.manage_student_device(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.student_devices(uuid,uuid),
  public.manage_student_device(uuid,uuid,uuid,text) TO service_role;

-- Only a new, verified session with another active device warrants an alert.
-- No raw session ID or user-agent is copied into the notification history.
CREATE OR REPLACE FUNCTION public.student_device_notice()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM public.student_devices(NEW.user_id, NEW.session_id) WHERE NOT current_device) THEN
    INSERT INTO public.in_app_notifications(user_id,kind,title,body,action_url,dedupe_key)
    VALUES(NEW.user_id,'account','Yeni cihaz oturumu',
      'Hesabında yeni bir oturum açıldı. Sen değilsen açık cihazlarını kontrol et.',
      '/ayarlar#hesap','device:' || NEW.control_id::text)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.student_device_notice() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE TRIGGER student_device_notice_on_insert
AFTER INSERT ON public.user_device_sessions FOR EACH ROW EXECUTE FUNCTION public.student_device_notice();

-- Cihaz sınırında da listede kullanılan geçerlilik kuralını uygula.
-- Bu işlev geçici oturum özelliği geri alınsa bile süresi dolan bir oturumu saymaz.
CREATE OR REPLACE FUNCTION public.touch_device_session(
  p_user_id uuid,
  p_session_id uuid,
  p_user_agent text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $BODY$
DECLARE
  v_keep CONSTANT integer := 2;
  v_owner uuid;
  v_revoked_at timestamptz;
  v_auth boolean := false;
  v_dropped uuid[] := '{}';
BEGIN
  IF p_user_id IS NULL OR p_session_id IS NULL THEN
    RETURN jsonb_build_object('revoked', false, 'skipped', true);
  END IF;

  -- Aynı hesaba iki cihaz aynı anda girerse sayım yarışmasın: kullanıcı başına işlem kilidi.
  PERFORM pg_advisory_xact_lock(hashtext('user_device_sessions:' || p_user_id::text));

  SELECT user_id, revoked_at INTO v_owner, v_revoked_at
    FROM public.user_device_sessions
   WHERE session_id = p_session_id;
  -- Oturum kimliği başka bir hesaba yazılmışsa dokunulmaz (olmaması gerekir; olursa kimseyi düşürmeyiz).
  IF FOUND AND v_owner <> p_user_id THEN
    RETURN jsonb_build_object('revoked', false, 'skipped', true);
  END IF;
  IF v_revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('revoked', true);
  END IF;

  -- Geçici oturum satırı yenileme hizmeti temizleyene kadar kalabilir.
  -- Görünen ve süresi dolmuş oturumu yeniden etkinleştirme, sayımı da çalıştırma.
  IF to_regclass('auth.sessions') IS NOT NULL AND has_schema_privilege('auth','USAGE')
     AND has_table_privilege('auth.sessions','SELECT') THEN
    IF EXISTS (SELECT 1 FROM auth.sessions s WHERE s.id=p_session_id AND s.user_id<>p_user_id) THEN
      RETURN jsonb_build_object('revoked', false, 'skipped', true);
    END IF;
    IF EXISTS (SELECT 1 FROM auth.sessions s WHERE s.id=p_session_id
               AND s.user_id=p_user_id AND s.not_after<=now()) THEN
      RETURN jsonb_build_object('revoked', true);
    END IF;
  END IF;

  INSERT INTO public.user_device_sessions AS d (session_id, user_id, user_agent)
  VALUES (p_session_id, p_user_id, NULLIF(left(COALESCE(p_user_agent, ''), 300), ''))
  ON CONFLICT (session_id) DO UPDATE
    SET last_seen_at = now(),
        user_agent = COALESCE(EXCLUDED.user_agent, d.user_agent);

  IF public.is_admin(p_user_id) THEN
    RETURN jsonb_build_object('revoked', false, 'exempt', true);
  END IF;

  -- auth.sessions'a bakılabiliyor mu. Yetki tek başına yetmez: bu istek canlı bir oturumdan geliyor, kendi
  -- satırımız görünmüyorsa (satır güvenliği, farklı şema) tabloya güvenilmez ve yalnız kendi kayıtlarımızla
  -- sayılır. Yoksa çıkış yapılmış her cihaz "bitti" sanılıp silinir, sınır sessizce kapanırdı.
  IF to_regclass('auth.sessions') IS NOT NULL
     AND has_schema_privilege('auth', 'USAGE')
     AND has_table_privilege('auth.sessions', 'SELECT')
     AND has_table_privilege('auth.sessions', 'DELETE') THEN
    v_auth := EXISTS (SELECT 1 FROM auth.sessions WHERE id = p_session_id AND user_id=p_user_id
                      AND (not_after IS NULL OR not_after>now()));
  END IF;

  -- Çıkış yapılmış ya da süresi dolmuş oturum artık cihaz değildir: sayılmaz, satırı silinir. Yoksa aynı
  -- bilgisayarda çıkıp yeniden giren öğrencinin ölü oturumları canlı telefonunu düşürürdü.
  IF v_auth THEN
    DELETE FROM public.user_device_sessions d
     WHERE d.user_id = p_user_id
       AND d.revoked_at IS NULL
       AND d.session_id <> p_session_id
       AND NOT EXISTS (SELECT 1 FROM auth.sessions s WHERE s.id = d.session_id
         AND s.user_id = d.user_id AND (s.not_after IS NULL OR s.not_after>now()));
  END IF;

  -- 30 gündür görünmeyen cihaz sayılmaz; düşürülen satır 30 gün durur (o cihazın giriş ekranı notu için).
  DELETE FROM public.user_device_sessions
   WHERE user_id = p_user_id
     AND session_id <> p_session_id
     AND ((revoked_at IS NULL AND last_seen_at < now() - interval '30 days')
       OR (revoked_at IS NOT NULL AND revoked_at < now() - interval '30 days'));

  -- Bu oturum ve en son görülen bir cihaz kalır; gerisi düşer.
  WITH ranked AS (
    SELECT session_id
      FROM public.user_device_sessions
     WHERE user_id = p_user_id
       AND revoked_at IS NULL
     ORDER BY (session_id = p_session_id) DESC, last_seen_at DESC, created_at DESC
    OFFSET v_keep
  ), dropped AS (
    UPDATE public.user_device_sessions d
       SET revoked_at = now()
      FROM ranked
     WHERE d.session_id = ranked.session_id
    RETURNING d.session_id
  )
  SELECT COALESCE(array_agg(session_id), '{}') INTO v_dropped FROM dropped;

  IF v_auth AND cardinality(v_dropped) > 0 THEN
    BEGIN
      -- Yenileme jetonları oturumla birlikte gider (auth.refresh_tokens → ON DELETE CASCADE).
      DELETE FROM auth.sessions WHERE id = ANY (v_dropped) AND user_id = p_user_id;
    EXCEPTION WHEN insufficient_privilege THEN
      -- Silinemediyse 2. yol çalışır: düşen cihazın bir sonraki sorusu {revoked: true} alır.
      NULL;
    END;
  END IF;

  RETURN jsonb_build_object('revoked', false, 'dropped', cardinality(v_dropped));
END;
$BODY$;

REVOKE ALL ON FUNCTION public.touch_device_session(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.touch_device_session(uuid, uuid, text) TO service_role;

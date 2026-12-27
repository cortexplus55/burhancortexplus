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

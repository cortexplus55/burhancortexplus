-- Güvenli elle bağlama (11 Aralık 2026, G-4). Ayarlar → Giriş yöntemleri'nde "Bağla" ve "Kaldır" güvenlik kontrollü.
--
-- identity_link_permits    Bağlama izni: öğrenci kimliğini doğruladıktan (şifre ya da e-posta kodu, ya da son 10 dakikada
--                          giriş) sonra sunucu yazar; 10 dakika geçerli, bir bağlamada tüketilir.
-- guard_identity_link      auth.identities'e BEFORE INSERT tetikleyici. Var olan bir hesaba Google ya da Apple kimliği
--                          ekleniyorsa ve kimliğin e-postası hesabınkiyle aynı değilse geçerli izin ister; yoksa ekleme
--                          reddedilir. Böylece elinde açık oturum olan biri Supabase'e doğrudan istek atıp bizim
--                          doğrulamamızı atlayamaz. Etkilenmeyenler: yeni kayıt (hesabın ilk kimliği), aynı e-postanın
--                          kendiliğinden birleşmesi (Supabase "automatic linking"), e-posta/şifre kimliği. Tetikleyicinin
--                          kendi hatası girişi DURDURMAZ (her beklenmeyen hata "izin ver"e düşer); yalnız bilinçli ret atar.
-- account_security_events  Bağlama / kaldırma kaydı: 24 saatlik kilit, günlük sınır ve e-postadaki "Bu ben değilim"
--                          bağlantısının dayanağı. Kimlik başına tek "bağlandı" satırı (çift kayıt yok).
-- account_reauth_codes     E-postayla gönderilen 6 haneli doğrulama kodunun özeti (kodun kendisi saklanmaz).
-- undo_identity_link       "Bu ben değilim": e-postadaki imzalı bağlantıyla yeni bağlanan Google / Apple kimliğini siler
--                          (hesabın en az bir başka kimliği kalıyorsa) ve app_metadata'daki sağlayıcı listesini düzeltir.
--
-- Erişim: üç tabloda satır güvenliği açık, politika yok; tarayıcı rolleri hiçbir şey okuyamaz ve yazamaz. İşlevler
-- SECURITY DEFINER, yalnız service_role çağırır. Yalnız ekleme: var olan hiçbir tablo, sütun, kısıt ya da satır değişmez.
-- İki kez çalıştırmak zararsız. YAYIN SIRASI: önce kod, sonra göç (kod göçsüz de çalışır: izin yazılamazsa "Bağla"
-- kibar bir hatayla durur; bayrak `AUTH_MANUAL_LINKING` göçten sonra açılır).

CREATE TABLE IF NOT EXISTS public.identity_link_permits (
  user_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('google', 'apple')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);

ALTER TABLE public.identity_link_permits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.identity_link_permits FROM PUBLIC;
REVOKE ALL ON TABLE public.identity_link_permits FROM anon;
REVOKE ALL ON TABLE public.identity_link_permits FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.identity_link_permits TO service_role;

CREATE TABLE IF NOT EXISTS public.account_security_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('identity_linked', 'identity_unlinked')),
  provider text NOT NULL CHECK (provider IN ('google', 'apple')),
  identity_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  undone_at timestamptz
);

CREATE INDEX IF NOT EXISTS account_security_events_user_idx
  ON public.account_security_events (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS account_security_events_identity_once
  ON public.account_security_events (identity_id, kind)
  WHERE identity_id IS NOT NULL;

ALTER TABLE public.account_security_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.account_security_events FROM PUBLIC;
REVOKE ALL ON TABLE public.account_security_events FROM anon;
REVOKE ALL ON TABLE public.account_security_events FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.account_security_events TO service_role;

CREATE TABLE IF NOT EXISTS public.account_reauth_codes (
  user_id uuid PRIMARY KEY,
  code_hash text NOT NULL CHECK (char_length(code_hash) BETWEEN 32 AND 128),
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  sent_count integer NOT NULL DEFAULT 1 CHECK (sent_count >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.account_reauth_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.account_reauth_codes FROM PUBLIC;
REVOKE ALL ON TABLE public.account_reauth_codes FROM anon;
REVOKE ALL ON TABLE public.account_reauth_codes FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.account_reauth_codes TO service_role;

CREATE OR REPLACE FUNCTION public.guard_identity_link()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_block boolean := false;
  v_existing integer;
  v_user_email text;
  v_identity_email text;
BEGIN
  BEGIN
    IF NEW.provider IN ('google', 'apple') AND NEW.user_id IS NOT NULL THEN
      SELECT count(*) INTO v_existing FROM auth.identities WHERE user_id = NEW.user_id;
      IF v_existing > 0 THEN
        SELECT lower(btrim(coalesce(email, ''))) INTO v_user_email FROM auth.users WHERE id = NEW.user_id;
        v_identity_email := lower(btrim(coalesce(NEW.identity_data ->> 'email', '')));
        IF v_identity_email = '' OR coalesce(v_user_email, '') = '' OR v_identity_email <> v_user_email THEN
          IF to_regclass('public.identity_link_permits') IS NOT NULL THEN
            DELETE FROM public.identity_link_permits
             WHERE user_id = NEW.user_id AND provider = NEW.provider AND expires_at > now();
            IF NOT FOUND THEN
              v_block := true;
            END IF;
          END IF;
        END IF;
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- Korumanın kendi hatası girişi durdurmaz.
    v_block := false;
  END;
  IF v_block THEN
    RAISE EXCEPTION 'identity_link_not_permitted' USING ERRCODE = 'P0001', HINT = 'reauth_required';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_identity_link() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_identity_link_before_insert ON auth.identities;
CREATE TRIGGER guard_identity_link_before_insert
  BEFORE INSERT ON auth.identities
  FOR EACH ROW EXECUTE FUNCTION public.guard_identity_link();

CREATE OR REPLACE FUNCTION public.undo_identity_link(p_user uuid, p_identity uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_provider text;
  v_others integer;
  v_providers jsonb;
  v_primary text;
BEGIN
  IF p_user IS NULL OR p_identity IS NULL THEN
    RETURN jsonb_build_object('removed', false, 'reason', 'invalid');
  END IF;
  SELECT provider INTO v_provider
    FROM auth.identities
   WHERE id = p_identity AND user_id = p_user AND provider IN ('google', 'apple');
  IF NOT FOUND THEN
    RETURN jsonb_build_object('removed', false, 'reason', 'not_found');
  END IF;
  SELECT count(*) INTO v_others FROM auth.identities WHERE user_id = p_user AND id <> p_identity;
  IF v_others < 1 THEN
    RETURN jsonb_build_object('removed', false, 'reason', 'last_method', 'provider', v_provider);
  END IF;
  DELETE FROM auth.identities WHERE id = p_identity AND user_id = p_user;
  -- Supabase'in kendi kaldırması gibi: sağlayıcı listesi kalan kimliklerden yeniden kurulur.
  SELECT coalesce(jsonb_agg(DISTINCT provider), '[]'::jsonb) INTO v_providers
    FROM auth.identities WHERE user_id = p_user;
  SELECT provider INTO v_primary FROM auth.identities WHERE user_id = p_user ORDER BY created_at ASC LIMIT 1;
  UPDATE auth.users
     SET raw_app_meta_data = jsonb_set(
           jsonb_set(coalesce(raw_app_meta_data, '{}'::jsonb), '{providers}', v_providers, true),
           '{provider}',
           CASE
             WHEN coalesce(raw_app_meta_data ->> 'provider', '') = v_provider THEN to_jsonb(coalesce(v_primary, 'email'))
             ELSE coalesce(raw_app_meta_data -> 'provider', to_jsonb(coalesce(v_primary, 'email')))
           END,
           true),
         updated_at = now()
   WHERE id = p_user;
  RETURN jsonb_build_object('removed', true, 'provider', v_provider);
END;
$$;

REVOKE ALL ON FUNCTION public.undo_identity_link(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.undo_identity_link(uuid, uuid) TO service_role;

-- Bağlama Supabase'de yeni bir oturum açar; tarayıcı yenisine geçer, eskisi açık kalırdı. Eski oturum sayılmaya devam
-- etseydi 2 cihaz sınırında öğrencinin öbür cihazı düşerdi. Yalnız bu kullanıcının o oturumu kapanır.
CREATE OR REPLACE FUNCTION public.retire_auth_session(p_user uuid, p_session uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  IF p_user IS NULL OR p_session IS NULL THEN
    RETURN false;
  END IF;
  IF to_regclass('public.user_device_sessions') IS NOT NULL THEN
    UPDATE public.user_device_sessions
       SET revoked_at = now()
     WHERE session_id = p_session AND user_id = p_user AND revoked_at IS NULL;
  END IF;
  BEGIN
    DELETE FROM auth.sessions WHERE id = p_session AND user_id = p_user;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege OR undefined_table THEN
    v_deleted := 0;
  END;
  RETURN v_deleted > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.retire_auth_session(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.retire_auth_session(uuid, uuid) TO service_role;

-- E-posta kodunun deneme hakkı: deneme kod karşılaştırılmadan ÖNCE sayılır (aynı anda gelen istekler sınırı aşamaz).
-- Hak bitmişse ya da kod yoksa satır dönmez.
CREATE OR REPLACE FUNCTION public.reauth_code_attempt(p_user uuid, p_max integer)
RETURNS TABLE (code_hash text, expires_at timestamptz, attempts integer)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  UPDATE public.account_reauth_codes AS c
     SET attempts = c.attempts + 1
   WHERE c.user_id = p_user AND c.attempts < p_max
  RETURNING c.code_hash, c.expires_at, c.attempts;
$$;

REVOKE ALL ON FUNCTION public.reauth_code_attempt(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reauth_code_attempt(uuid, integer) TO service_role;

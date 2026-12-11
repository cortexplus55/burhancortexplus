-- Canlı sesli öğretmen: ilk 2 dakika hediye (11 Aralık 2026, T-3; ürün sahibinin kararı).
--
-- Doğrulanmış hesap başına bir kez, 120 saniye; aynı posta kutusunun (normalize_email: Gmail nokta ve +etiket) başka
-- hesabı ikinci kez alamaz. Günlük küresel tavan (varsayılan 200; kokpitten `feature_flags.voice_gift.metadata.daily_cap`)
-- dolunca o Türkiye gününde hediye yok, kredili yol açık. Bağlantı kurulamazsa ya da ilk saniyelerde teknik hatayla
-- biterse hak geri verilir (`release_voice_gift`).
--
-- Yalnız ekler; kod onsuz çalışır (hediye sunulmaz, bugünkü kredili yol). Bütün işlevler SECURITY DEFINER, yalnız
-- service_role; tablolara tarayıcının izni yok. Hesap silinince hakkın satırı da silinir (kişisel veri saklanmaz; posta
-- kutusu kuralı davet hediyesindeki gibi yaşayan hesaplar arasında).

CREATE TABLE IF NOT EXISTS public.voice_gift_claims (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id text NOT NULL,
  day date NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.voice_gift_days (
  day date PRIMARY KEY,
  claimed integer NOT NULL DEFAULT 0 CHECK (claimed >= 0)
);

ALTER TABLE public.voice_gift_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_gift_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.voice_gift_claims FROM anon, authenticated;
REVOKE ALL ON public.voice_gift_days FROM anon, authenticated;
GRANT ALL ON public.voice_gift_claims TO service_role;
GRANT ALL ON public.voice_gift_days TO service_role;

-- Hakkın durumu: 'eligible' | 'used' | 'alias_used' | 'unverified' | 'cap' | 'no_user'. Yalnız okur.
CREATE OR REPLACE FUNCTION public.voice_gift_status(p_user uuid, p_cap integer)
RETURNS text AS $BODY$
DECLARE
  v_email text;
  v_day date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
  v_claimed integer;
BEGIN
  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = p_user;
  IF v_email IS NULL THEN
    RETURN 'no_user';
  END IF;
  IF NOT public.account_verified(p_user) THEN
    RETURN 'unverified';
  END IF;
  IF EXISTS (SELECT 1 FROM public.voice_gift_claims c WHERE c.user_id = p_user) THEN
    RETURN 'used';
  END IF;
  IF EXISTS (
    SELECT 1
      FROM public.voice_gift_claims c
      JOIN auth.users u ON u.id = c.user_id
     WHERE public.normalize_email(u.email) = public.normalize_email(v_email)
  ) THEN
    RETURN 'alias_used';
  END IF;
  SELECT d.claimed INTO v_claimed FROM public.voice_gift_days d WHERE d.day = v_day;
  IF COALESCE(v_claimed, 0) >= GREATEST(COALESCE(p_cap, 0), 0) THEN
    RETURN 'cap';
  END IF;
  RETURN 'eligible';
END;
$BODY$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- Hakkı alır: 'claimed' ya da durumun ret sebebi. Aynı posta kutusu kilidi altında; günlük sayaç yarışsız artar.
CREATE OR REPLACE FUNCTION public.claim_voice_gift(p_user uuid, p_cap integer, p_session text)
RETURNS text AS $BODY$
DECLARE
  v_email text;
  v_status text;
  v_day date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
  v_count integer;
BEGIN
  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = p_user;
  IF v_email IS NULL THEN
    RETURN 'no_user';
  END IF;
  -- Aynı kutunun iki hesabı aynı anda isterse yalnız biri alır.
  PERFORM pg_advisory_xact_lock(hashtext('voice_gift:' || public.normalize_email(v_email)));
  v_status := public.voice_gift_status(p_user, p_cap);
  IF v_status <> 'eligible' THEN
    RETURN v_status;
  END IF;
  INSERT INTO public.voice_gift_days (day, claimed)
       VALUES (v_day, 1)
  ON CONFLICT (day) DO UPDATE
          SET claimed = public.voice_gift_days.claimed + 1
        WHERE public.voice_gift_days.claimed < GREATEST(COALESCE(p_cap, 0), 0)
  RETURNING claimed INTO v_count;
  IF v_count IS NULL THEN
    RETURN 'cap';
  END IF;
  INSERT INTO public.voice_gift_claims (user_id, session_id, day) VALUES (p_user, COALESCE(p_session, ''), v_day);
  RETURN 'claimed';
END;
$BODY$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- Bağlantı kurulamadı ya da ilk saniyelerde teknik hatayla bitti: hak geri verilir (aynı oturumun hakkı, bir kez).
CREATE OR REPLACE FUNCTION public.release_voice_gift(p_user uuid, p_session text)
RETURNS boolean AS $BODY$
DECLARE
  v_day date;
BEGIN
  DELETE FROM public.voice_gift_claims c
   WHERE c.user_id = p_user AND c.session_id = COALESCE(p_session, '')
  RETURNING c.day INTO v_day;
  IF v_day IS NULL THEN
    RETURN false;
  END IF;
  UPDATE public.voice_gift_days SET claimed = GREATEST(claimed - 1, 0) WHERE day = v_day;
  RETURN true;
END;
$BODY$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE EXECUTE ON FUNCTION public.voice_gift_status(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_voice_gift(uuid, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.release_voice_gift(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.voice_gift_status(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_voice_gift(uuid, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_voice_gift(uuid, text) TO service_role;

-- Kokpitten açılıp kapatılır; tavan `metadata.daily_cap` (varsayılan 200).
INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('voice_gift', true,
   'Canlı sesli öğretmende ilk 2 dakika hediye. Kapalıyken yeni hediye verilmez. Günlük tavan: metadata.daily_cap (varsayılan 200).')
ON CONFLICT (key) DO NOTHING;

UPDATE public.feature_flags
   SET metadata = jsonb_build_object('daily_cap', 200)
 WHERE key = 'voice_gift' AND (metadata IS NULL OR metadata = '{}'::jsonb);

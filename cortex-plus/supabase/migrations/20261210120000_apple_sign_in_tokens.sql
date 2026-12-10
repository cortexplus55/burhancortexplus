-- Apple ile giriş: belirteç saklama ve iptal (10 Aralık 2026, G-3; App Store 5.1.1(v)).
--
-- apple_sign_in_tokens   Apple'ın yenileme belirteci, APP_SECRET'ten türeyen anahtarla AES-256-GCM şifreli
--                        (`src/lib/security/token-crypto.ts`). Hesap silinirken Apple'da iptal edilir; iptal
--                        başarısızsa satır "bekliyor" kalır, günlük tur bir kez daha dener ve satırı siler. Hesaba
--                        yabancı anahtar YOK: satır, hesap silindikten sonra o tek deneme için yaşamalı.
-- user_id_for_apple_sub  Apple'ın bildirimindeki `sub`tan hesabı bulur (auth.identities, sağlayıcı apple).
--
-- Erişim: satır güvenliği açık, politika yok; tarayıcı rolleri hiçbir şey okuyamaz ve yazamaz. Okuma ve yazma yalnız
-- sunucu anahtarıyla. Yalnız ekleme: var olan hiçbir tablo, sütun, kısıt ya da satır değişmez. İki kez çalıştırmak
-- zararsız. YAYIN SIRASI: kod göçsüz de çalışır (saklama ve iptal atlanır, bildirim ucu hesabı bulamaz).

CREATE TABLE IF NOT EXISTS public.apple_sign_in_tokens (
  user_id uuid PRIMARY KEY,
  apple_sub text NOT NULL CHECK (char_length(apple_sub) BETWEEN 1 AND 255),
  client_id text NOT NULL CHECK (char_length(client_id) BETWEEN 1 AND 255),
  refresh_token_enc text NOT NULL CHECK (char_length(refresh_token_enc) BETWEEN 1 AND 8000),
  revoke_pending_at timestamptz,
  revoke_attempts integer NOT NULL DEFAULT 0 CHECK (revoke_attempts >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS apple_sign_in_tokens_sub_idx ON public.apple_sign_in_tokens (apple_sub);
CREATE INDEX IF NOT EXISTS apple_sign_in_tokens_pending_idx
  ON public.apple_sign_in_tokens (revoke_pending_at)
  WHERE revoke_pending_at IS NOT NULL;

ALTER TABLE public.apple_sign_in_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.apple_sign_in_tokens FROM PUBLIC;
REVOKE ALL ON TABLE public.apple_sign_in_tokens FROM anon;
REVOKE ALL ON TABLE public.apple_sign_in_tokens FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.apple_sign_in_tokens TO service_role;

CREATE OR REPLACE FUNCTION public.user_id_for_apple_sub(p_sub text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user uuid;
BEGIN
  IF p_sub IS NULL OR char_length(p_sub) = 0 OR to_regclass('auth.identities') IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT i.user_id INTO v_user
    FROM auth.identities i
   WHERE i.provider = 'apple' AND i.provider_id = p_sub
   LIMIT 1;
  RETURN v_user;
END;
$$;

REVOKE ALL ON FUNCTION public.user_id_for_apple_sub(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_id_for_apple_sub(text) TO service_role;

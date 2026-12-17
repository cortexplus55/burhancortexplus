-- K0 (17 Aralık 2026): cihaz başına bir kez ödül kuralı. Yalnız ekler; kod bu tablo yokken de çalışır (cihaz kuralı
-- atlanır, günlüğe yazılır). Ödül bayrakları (free_daily_credits, referral_v2) açılmadan ÖNCE uygulanmalı.
-- Cihaz kimliğinin yalnız SHA-256 özeti saklanır. Hesap silinince bağ kalkar ama cihaz "kullanıldı" kalır (aynı
-- cihazda silip yeniden açmak ikinci ödül vermez).

CREATE TABLE IF NOT EXISTS public.device_rewards (
  device_hash text NOT NULL CHECK (device_hash ~ '^[0-9a-f]{64}$'),
  kind text NOT NULL CHECK (kind IN ('welcome', 'free_daily', 'referral')),
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (device_hash, kind)
);

ALTER TABLE public.device_rewards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.device_rewards FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS device_rewards_user_idx ON public.device_rewards (user_id);

-- Cihazı bu ödül için hesaba bağlar. Bağ yoksa yazar ve true; aynı hesaba bağlıysa true; başka hesaba (ya da silinmiş
-- hesaba) bağlıysa false.
CREATE OR REPLACE FUNCTION public.claim_device_reward(p_device_hash text, p_kind text, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner uuid;
  v_found boolean;
BEGIN
  INSERT INTO public.device_rewards (device_hash, kind, user_id)
  VALUES (p_device_hash, p_kind, p_user_id)
  ON CONFLICT (device_hash, kind) DO NOTHING;
  IF FOUND THEN
    RETURN true;
  END IF;
  SELECT user_id, true INTO v_owner, v_found FROM public.device_rewards
  WHERE device_hash = p_device_hash AND kind = p_kind;
  RETURN v_found AND v_owner IS NOT NULL AND v_owner = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_device_reward(text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_device_reward(text, text, uuid) TO service_role;

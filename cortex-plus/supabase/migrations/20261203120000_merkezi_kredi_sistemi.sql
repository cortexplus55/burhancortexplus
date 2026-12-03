-- Merkezi Kredi Sistemi (3 Aralık 2026, Burhan'ın kararı): iki havuzlu kredi (Paket Kredisi + süresiz Ek Kredi),
-- tek merkezden fiyat (kodda `src/lib/credits/config.ts`), atomik ve çift kesinti yapmayan harcama, havuzuna birebir iade.
--
-- Bilerek değişen eski kararlar (Kredi v3 24 Ekim, Faz 4 19 Kasım): Plus ayda 4.350 → 600, Sınav Haftası 2.500 → 350,
-- Sigma 14.500 → 2.200; ücretsiz sayaçlar (günde 3 mesaj, ayda 7 fotoğraf, tek ders) yerine doğrulanmış hesaba bir kez
-- 25 Kredi Hediye; Ek Kredi paketleri 200 (₺199) ve 600 (₺599), eski 50/150/400 satıştan kalkar.
--
-- Şema (Burhan'ın kararı, 3 Aralık 2026): var olan tablolar genişler, paralel tablo yok.
--   credit_wallets  + period_credits, period_credits_total, period_expires_at, bonus_topup_credits,
--                     welcome_credits_granted_at. Eski sütunlar (balance, free_allowance_remaining, period_*) yalnız
--                     geçmiş; yeni kod okumaz. Eski süresiz bakiyeler TAŞINMAZ (Burhan'ın kararı: sıfırla).
--   credit_ledger   + feature_key, amount, deducted_from_period, deducted_from_bonus; yeni kayıt türleri.
--   credit_reservations + ledger_key: rezervasyon yaşam döngüsü (sahiplenme, kesinleşme, iade) aynen; kesinti artık
--                     ayırma anında yeni havuzlardan, iade aynı havuzlara.
-- İlkel RPC'ler: deduct_user_credits, refund_user_credits, grant_welcome_credits, grant_period_credits,
-- grant_topup_credits. Hepsi SECURITY DEFINER, yalnız service_role; tarayıcı cüzdanı ve defteri yalnız okur
-- (wallets_own, ledger_own politikaları init'ten).
--
-- Yalnız ekler ve aynı imzayla yeniden tanımlar; tablo, sütun ve satır silinmez. İki kez çalışınca aynı sonuç
-- (idempotent: hediye ve dönem kredisi anahtarla, hoş geldin hediyesi welcome_credits_granted_at ile tek kez).
--
-- Yayın sırası: ÖNCE bu göç, sonra kod. Eski kod bu göçten sonra da çalışır (credit_reserve / credit_reserve_metered
-- tanımlı kalır, eski sütunları okur); yeni kod yalnız yeni fonksiyonları çağırır.
--
-- Kayıt satırı aynı çalıştırmada, sona:
--   insert into supabase_migrations.schema_migrations (version, name) values ('20261203120000', 'merkezi_kredi_sistemi')
--     on conflict (version) do nothing;
-- Doğrulama:
--   select slug, monthly_allowance, credit_amount, active from public.plans order by sort_order;
--   select count(*) filter (where welcome_credits_granted_at is not null) as hosgeldin,
--          count(*) filter (where period_credits > 0) as paketli from public.credit_wallets;

-- 1) Cüzdan: iki havuz ------------------------------------------------------------------------------------------------
ALTER TABLE public.credit_wallets
  ADD COLUMN IF NOT EXISTS period_credits integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS period_credits_total integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS period_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS bonus_topup_credits integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS welcome_credits_granted_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'credit_wallets_period_credits_check') THEN
    ALTER TABLE public.credit_wallets ADD CONSTRAINT credit_wallets_period_credits_check CHECK (period_credits >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'credit_wallets_bonus_topup_credits_check') THEN
    ALTER TABLE public.credit_wallets
      ADD CONSTRAINT credit_wallets_bonus_topup_credits_check CHECK (bonus_topup_credits >= 0);
  END IF;
END $$;

-- 2) Defter: havuz ayrıntısı ve yeni kayıt türleri (append-only; mutasyon yalnız aşağıdaki fonksiyonlardan) ---------
ALTER TABLE public.credit_ledger
  ADD COLUMN IF NOT EXISTS feature_key text,
  ADD COLUMN IF NOT EXISTS amount integer,
  ADD COLUMN IF NOT EXISTS deducted_from_period integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deducted_from_bonus integer NOT NULL DEFAULT 0;

ALTER TABLE public.credit_ledger DROP CONSTRAINT IF EXISTS credit_ledger_entry_type_check;
ALTER TABLE public.credit_ledger ADD CONSTRAINT credit_ledger_entry_type_check CHECK (entry_type IN (
  'grant', 'reserve', 'commit', 'refund', 'purchase', 'adjustment',
  'welcome_grant', 'period_grant', 'topup_grant', 'debit', 'period_expire'
));

CREATE INDEX IF NOT EXISTS credit_ledger_user_created_idx ON public.credit_ledger (user_id, created_at DESC);

-- 3) Rezervasyon: yeni sistemdeki kesintinin defter anahtarı (eski satırlarda boş) ---------------------------------
ALTER TABLE public.credit_reservations ADD COLUMN IF NOT EXISTS ledger_key text;

-- 4) Sabitler: kodla aynı değer (bekçi `merkezi-kredi-sql.test.ts` karşılaştırır) ----------------------------------
CREATE OR REPLACE FUNCTION public.welcome_credit_amount()
RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 25 $$;

-- 5) Süresi dolan paket kredisi: kilit altında 0'lanır ve deftere yazılır (çağıran cüzdanı kilitler) ---------------
CREATE OR REPLACE FUNCTION public.credit_expire_period(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  w public.credit_wallets%ROWTYPE;
BEGIN
  SELECT * INTO w FROM public.credit_wallets WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND OR w.period_expires_at IS NULL OR w.period_expires_at > now() OR w.period_credits = 0 THEN
    RETURN;
  END IF;
  UPDATE public.credit_wallets SET period_credits = 0, updated_at = now() WHERE user_id = p_user_id;
  INSERT INTO public.credit_ledger (
    user_id, delta, balance_before, balance_after, entry_type, idempotency_key, amount,
    deducted_from_period, metadata
  ) VALUES (
    p_user_id, -w.period_credits, w.period_credits + w.bonus_topup_credits, w.bonus_topup_credits, 'period_expire',
    'period_expire:' || to_char(w.period_expires_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISSUS'), w.period_credits,
    w.period_credits, jsonb_build_object('period_expires_at', w.period_expires_at)
  )
  ON CONFLICT (user_id, idempotency_key) DO NOTHING;
END;
$$;

-- 6) Kesinti: önce Paket Kredisi, yetmezse Ek Kredi; aynı anahtar ikinci kez kesmez ----------------------------------
CREATE OR REPLACE FUNCTION public.deduct_user_credits(
  p_user_id uuid,
  p_amount integer,
  p_feature_key text,
  p_idempotency_key text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  w public.credit_wallets%ROWTYPE;
  v_prev public.credit_ledger%ROWTYPE;
  v_amount integer := GREATEST(COALESCE(p_amount, 0), 0);
  v_total integer;
  v_from_period integer;
  v_from_bonus integer;
  v_id uuid;
  v_exempt boolean := false;
  v_meta jsonb := COALESCE(p_metadata, '{}'::jsonb);
BEGIN
  IF p_user_id IS NULL OR COALESCE(p_idempotency_key, '') = '' THEN
    RAISE EXCEPTION 'invalid_credit_request';
  END IF;

  INSERT INTO public.credit_wallets (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO w FROM public.credit_wallets WHERE user_id = p_user_id FOR UPDATE;

  -- İdempotentlik kilitten SONRA: aynı anahtarla eşzamanlı ikinci istek ilkinin kaydını görür.
  SELECT * INTO v_prev FROM public.credit_ledger
   WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true, 'already_processed', true, 'charged', 0, 'ledger_id', v_prev.id,
      'deducted_from_period', 0, 'deducted_from_bonus', 0,
      'period_credits', w.period_credits, 'bonus_topup_credits', w.bonus_topup_credits,
      'balance', w.period_credits + w.bonus_topup_credits
    );
  END IF;

  PERFORM public.credit_expire_period(p_user_id);
  SELECT * INTO w FROM public.credit_wallets WHERE user_id = p_user_id FOR UPDATE;
  v_total := w.period_credits + w.bonus_topup_credits;

  -- Kurucu ve yönetici sınırsız (Burhan'ın kararı); "Ücretsiz gibi gör" açıkken kendi cüzdanından öder.
  BEGIN
    v_exempt := public.is_admin(p_user_id)
      AND NOT EXISTS (SELECT 1 FROM public.admin_free_preview f WHERE f.user_id = p_user_id);
  EXCEPTION WHEN OTHERS THEN
    v_exempt := false;
  END;

  IF v_exempt THEN
    INSERT INTO public.credit_ledger (
      user_id, delta, balance_before, balance_after, entry_type, action_code, feature_key, idempotency_key,
      amount, deducted_from_period, deducted_from_bonus, metadata
    ) VALUES (
      p_user_id, 0, v_total, v_total, 'debit', NULLIF(v_meta ->> 'action_code', ''), p_feature_key,
      p_idempotency_key, 0, 0, 0, v_meta || jsonb_build_object('exempt', true, 'nominal_cost', v_amount)
    ) RETURNING id INTO v_id;
    RETURN jsonb_build_object(
      'ok', true, 'already_processed', false, 'charged', 0, 'exempt', true, 'ledger_id', v_id,
      'deducted_from_period', 0, 'deducted_from_bonus', 0,
      'period_credits', w.period_credits, 'bonus_topup_credits', w.bonus_topup_credits, 'balance', v_total
    );
  END IF;

  IF v_total < v_amount THEN
    RETURN jsonb_build_object(
      'ok', false, 'error', 'INSUFFICIENT_CREDITS',
      'required', v_amount, 'available', v_total, 'deficit', v_amount - v_total
    );
  END IF;

  v_from_period := LEAST(w.period_credits, v_amount);
  v_from_bonus := v_amount - v_from_period;

  UPDATE public.credit_wallets
     SET period_credits = period_credits - v_from_period,
         bonus_topup_credits = bonus_topup_credits - v_from_bonus,
         updated_at = now()
   WHERE user_id = p_user_id;

  INSERT INTO public.credit_ledger (
    user_id, delta, balance_before, balance_after, entry_type, action_code, feature_key, idempotency_key,
    amount, deducted_from_period, deducted_from_bonus, metadata
  ) VALUES (
    p_user_id, -v_amount, v_total, v_total - v_amount, 'debit', NULLIF(v_meta ->> 'action_code', ''), p_feature_key,
    p_idempotency_key, v_amount, v_from_period, v_from_bonus,
    v_meta || jsonb_build_object('period_expires_at', w.period_expires_at)
  ) RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'ok', true, 'already_processed', false, 'charged', v_amount, 'ledger_id', v_id,
    'deducted_from_period', v_from_period, 'deducted_from_bonus', v_from_bonus,
    'period_credits', w.period_credits - v_from_period,
    'bonus_topup_credits', w.bonus_topup_credits - v_from_bonus,
    'balance', v_total - v_amount
  );
END;
$$;

-- 7) İade: kesintinin havuzlarına birebir. Paket kısmı, kesildiği dönem sürüyorsa Paket Kredisi'ne; dönem dolduysa ya
--    da yeni paket geldiyse Ek Kredi'ye (süresi geçmiş hak yeni döneme taşınmaz, ama öğrenci de kaybetmez). ----------
CREATE OR REPLACE FUNCTION public.refund_user_credits(
  p_user_id uuid,
  p_original_idempotency_key text,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  w public.credit_wallets%ROWTYPE;
  d public.credit_ledger%ROWTYPE;
  v_prev public.credit_ledger%ROWTYPE;
  v_key text := 'refund:' || p_original_idempotency_key;
  v_to_period integer := 0;
  v_to_bonus integer := 0;
  v_total integer;
  v_id uuid;
  v_debit_period timestamptz;
BEGIN
  IF p_user_id IS NULL OR COALESCE(p_original_idempotency_key, '') = '' THEN
    RAISE EXCEPTION 'invalid_credit_request';
  END IF;

  INSERT INTO public.credit_wallets (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO w FROM public.credit_wallets WHERE user_id = p_user_id FOR UPDATE;

  SELECT * INTO v_prev FROM public.credit_ledger WHERE user_id = p_user_id AND idempotency_key = v_key;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'already_processed', true, 'refunded', 0, 'ledger_id', v_prev.id,
      'balance', w.period_credits + w.bonus_topup_credits);
  END IF;

  SELECT * INTO d FROM public.credit_ledger
   WHERE user_id = p_user_id AND idempotency_key = p_original_idempotency_key AND entry_type = 'debit';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ORIGINAL_NOT_FOUND', 'refunded', 0);
  END IF;

  PERFORM public.credit_expire_period(p_user_id);
  SELECT * INTO w FROM public.credit_wallets WHERE user_id = p_user_id FOR UPDATE;

  BEGIN
    v_debit_period := NULLIF(d.metadata ->> 'period_expires_at', '')::timestamptz;
  EXCEPTION WHEN OTHERS THEN
    v_debit_period := NULL;
  END;

  IF d.deducted_from_period > 0 THEN
    IF w.period_expires_at IS NOT NULL AND w.period_expires_at > now()
       AND v_debit_period IS NOT NULL AND v_debit_period = w.period_expires_at THEN
      v_to_period := d.deducted_from_period;
    ELSE
      v_to_bonus := d.deducted_from_period;
    END IF;
  END IF;
  v_to_bonus := v_to_bonus + d.deducted_from_bonus;
  v_total := w.period_credits + w.bonus_topup_credits;

  UPDATE public.credit_wallets
     SET period_credits = period_credits + v_to_period,
         bonus_topup_credits = bonus_topup_credits + v_to_bonus,
         updated_at = now()
   WHERE user_id = p_user_id;

  INSERT INTO public.credit_ledger (
    user_id, delta, balance_before, balance_after, entry_type, action_code, feature_key, idempotency_key,
    reference_id, amount, deducted_from_period, deducted_from_bonus, metadata
  ) VALUES (
    p_user_id, v_to_period + v_to_bonus, v_total, v_total + v_to_period + v_to_bonus, 'refund', d.action_code,
    d.feature_key, v_key, d.id, v_to_period + v_to_bonus, v_to_period, v_to_bonus,
    jsonb_build_object('reason', p_reason, 'original_key', p_original_idempotency_key,
      'original_from_period', d.deducted_from_period, 'original_from_bonus', d.deducted_from_bonus)
  ) RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'ok', true, 'already_processed', false, 'refunded', v_to_period + v_to_bonus, 'ledger_id', v_id,
    'restored_to_period', v_to_period, 'restored_to_bonus', v_to_bonus,
    'balance', v_total + v_to_period + v_to_bonus
  );
END;
$$;

-- 8) Hoş geldin hediyesi: yalnız doğrulanmış hesaba (Google ya da onaylı e-posta), hesap başına bir kez --------------
CREATE OR REPLACE FUNCTION public.grant_welcome_credits(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  w public.credit_wallets%ROWTYPE;
  v_verified boolean;
  v_amount integer := public.welcome_credit_amount();
  v_key text := 'welcome:' || p_user_id::text;
  v_total integer;
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'invalid_credit_request'; END IF;
  BEGIN
    v_verified := public.account_verified(p_user_id);
  EXCEPTION WHEN OTHERS THEN
    v_verified := false;
  END;
  IF NOT COALESCE(v_verified, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_VERIFIED', 'granted', 0);
  END IF;

  INSERT INTO public.credit_wallets (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO w FROM public.credit_wallets WHERE user_id = p_user_id FOR UPDATE;
  v_total := w.period_credits + w.bonus_topup_credits;

  IF w.welcome_credits_granted_at IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.credit_ledger WHERE user_id = p_user_id AND idempotency_key = v_key) THEN
    RETURN jsonb_build_object('ok', true, 'already_processed', true, 'granted', 0, 'balance', v_total);
  END IF;

  UPDATE public.credit_wallets
     SET bonus_topup_credits = bonus_topup_credits + v_amount,
         welcome_credits_granted_at = now(),
         updated_at = now()
   WHERE user_id = p_user_id;

  INSERT INTO public.credit_ledger (
    user_id, delta, balance_before, balance_after, entry_type, idempotency_key, amount, metadata
  ) VALUES (
    p_user_id, v_amount, v_total, v_total + v_amount, 'welcome_grant', v_key, v_amount,
    jsonb_build_object('reason', 'welcome')
  );

  RETURN jsonb_build_object('ok', true, 'already_processed', false, 'granted', v_amount, 'balance', v_total + v_amount);
END;
$$;

-- 9) Paket Kredisi: abonelik açıldı ya da yenilendi. Havuz yeni paketin kredisiyle YENİLENİR (eklenmez);
--    Ek Kredi'ye dokunulmaz. ------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grant_period_credits(
  p_user_id uuid,
  p_amount integer,
  p_expires_at timestamptz,
  p_idempotency_key text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  w public.credit_wallets%ROWTYPE;
  v_amount integer := GREATEST(COALESCE(p_amount, 0), 0);
  v_total integer;
BEGIN
  IF p_user_id IS NULL OR COALESCE(p_idempotency_key, '') = '' THEN RAISE EXCEPTION 'invalid_credit_request'; END IF;
  INSERT INTO public.credit_wallets (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO w FROM public.credit_wallets WHERE user_id = p_user_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.credit_ledger WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key) THEN
    RETURN jsonb_build_object('ok', true, 'already_processed', true, 'granted', 0,
      'balance', w.period_credits + w.bonus_topup_credits);
  END IF;

  PERFORM public.credit_expire_period(p_user_id);
  SELECT * INTO w FROM public.credit_wallets WHERE user_id = p_user_id FOR UPDATE;
  v_total := w.period_credits + w.bonus_topup_credits;

  UPDATE public.credit_wallets
     SET period_credits = v_amount,
         period_credits_total = v_amount,
         period_expires_at = p_expires_at,
         updated_at = now()
   WHERE user_id = p_user_id;

  INSERT INTO public.credit_ledger (
    user_id, delta, balance_before, balance_after, entry_type, idempotency_key, amount, metadata
  ) VALUES (
    p_user_id, v_amount - w.period_credits, v_total, w.bonus_topup_credits + v_amount, 'period_grant',
    p_idempotency_key, v_amount,
    COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object('expires_at', p_expires_at, 'replaced', w.period_credits)
  );

  RETURN jsonb_build_object('ok', true, 'already_processed', false, 'granted', v_amount,
    'period_expires_at', p_expires_at, 'balance', w.bonus_topup_credits + v_amount);
END;
$$;

-- 10) Ek Kredi: satın alınan paket, davet ve promosyon hediyesi. Süresiz. --------------------------------------------
CREATE OR REPLACE FUNCTION public.grant_topup_credits(
  p_user_id uuid,
  p_amount integer,
  p_idempotency_key text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  w public.credit_wallets%ROWTYPE;
  v_amount integer := GREATEST(COALESCE(p_amount, 0), 0);
  v_total integer;
BEGIN
  IF p_user_id IS NULL OR COALESCE(p_idempotency_key, '') = '' THEN RAISE EXCEPTION 'invalid_credit_request'; END IF;
  INSERT INTO public.credit_wallets (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO w FROM public.credit_wallets WHERE user_id = p_user_id FOR UPDATE;
  v_total := w.period_credits + w.bonus_topup_credits;
  IF v_amount = 0
     OR EXISTS (SELECT 1 FROM public.credit_ledger WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key) THEN
    RETURN jsonb_build_object('ok', true, 'already_processed', v_amount > 0, 'granted', 0, 'balance', v_total);
  END IF;

  UPDATE public.credit_wallets
     SET bonus_topup_credits = bonus_topup_credits + v_amount, updated_at = now()
   WHERE user_id = p_user_id;

  INSERT INTO public.credit_ledger (
    user_id, delta, balance_before, balance_after, entry_type, idempotency_key, amount, metadata
  ) VALUES (
    p_user_id, v_amount, v_total, v_total + v_amount, 'topup_grant', p_idempotency_key, v_amount,
    COALESCE(p_metadata, '{}'::jsonb)
  );

  RETURN jsonb_build_object('ok', true, 'already_processed', false, 'granted', v_amount, 'balance', v_total + v_amount);
END;
$$;

-- 11) Eski hediye yolu (davet, sınıf klonu, soru bildirimi, kaydedilemeyen üretimin iadesi) Ek Kredi'ye yazar. -------
CREATE OR REPLACE FUNCTION public.credit_gift(p_user_id uuid, p_amount integer, p_key text, p_meta jsonb)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  r jsonb;
BEGIN
  IF COALESCE(p_amount, 0) <= 0 OR p_user_id IS NULL OR COALESCE(p_key, '') = '' THEN RETURN false; END IF;
  r := public.grant_topup_credits(p_user_id, p_amount, p_key, COALESCE(p_meta, '{}'::jsonb));
  RETURN COALESCE((r ->> 'granted')::integer, 0) > 0;
END;
$$;

-- 12) Rezervasyon yaşam döngüsü yeni havuzlarda. Tutar koddan gelir (`config.ts`, tek kaynak); `credit_rules` yalnız
--     yönetim görünümü için aynalanır. Sahiplenme (credit_claim_operation) değişmedi. -------------------------------
CREATE OR REPLACE FUNCTION public.credit_reserve_amount(
  p_user_id uuid,
  p_action_code text,
  p_amount integer,
  p_idempotency_key text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_previous public.credit_reservations%ROWTYPE;
  v_attempt integer := 1;
  v_ledger_key text;
  r jsonb;
  v_res_id uuid;
BEGIN
  IF p_user_id IS NULL OR COALESCE(p_idempotency_key, '') = '' OR COALESCE(p_action_code, '') = '' THEN
    RAISE EXCEPTION 'invalid_credit_request';
  END IF;

  -- Kilit sırası her yerde aynı: cüzdan → rezervasyon.
  INSERT INTO public.credit_wallets (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
  PERFORM 1 FROM public.credit_wallets WHERE user_id = p_user_id FOR UPDATE;

  SELECT * INTO v_previous FROM public.credit_reservations
   WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key FOR UPDATE;
  IF FOUND THEN
    IF v_previous.action_code <> p_action_code THEN RAISE EXCEPTION 'operation_action_mismatch'; END IF;
    -- Süren ya da bitmiş aynı işlem: ikinci kesinti yok, aynı rezervasyon döner.
    IF v_previous.status <> 'refunded' THEN RETURN v_previous.id; END IF;
    v_attempt := v_previous.attempt + 1;
  END IF;

  -- Eski sistemin defter anahtarlarıyla çakışmasın diye yeni kesintiler "mk:" önekli.
  v_ledger_key := 'mk:' || p_idempotency_key
    || CASE WHEN v_attempt > 1 THEN ':attempt:' || v_attempt::text ELSE '' END;
  r := public.deduct_user_credits(
    p_user_id, p_amount, p_action_code, v_ledger_key,
    COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object('action_code', p_action_code, 'attempt', v_attempt)
  );
  IF NOT COALESCE((r ->> 'ok')::boolean, false) THEN
    RAISE EXCEPTION 'insufficient_credits:%:%', COALESCE(r ->> 'required', '0'), COALESCE(r ->> 'available', '0');
  END IF;

  IF v_previous.id IS NOT NULL THEN
    UPDATE public.credit_reservations
       SET operation_key = COALESCE(operation_key, p_idempotency_key),
           idempotency_key = p_idempotency_key || ':refunded:' || id::text
     WHERE id = v_previous.id;
  END IF;

  INSERT INTO public.credit_reservations (
    user_id, action_code, amount, free_spent, idempotency_key, operation_key, attempt, ledger_key
  ) VALUES (
    p_user_id, p_action_code, COALESCE((r ->> 'charged')::integer, 0),
    COALESCE((r ->> 'deducted_from_period')::integer, 0), p_idempotency_key, p_idempotency_key, v_attempt,
    v_ledger_key
  ) RETURNING id INTO v_res_id;

  UPDATE public.credit_ledger SET reference_id = v_res_id
   WHERE user_id = p_user_id AND idempotency_key = v_ledger_key;

  RETURN v_res_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.credit_commit(p_reservation_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r public.credit_reservations%ROWTYPE; w public.credit_wallets%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.credit_reservations WHERE id = p_reservation_id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO w FROM public.credit_wallets WHERE user_id = r.user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'wallet_not_found'; END IF;
  SELECT * INTO r FROM public.credit_reservations WHERE id = p_reservation_id FOR UPDATE;
  IF r.status <> 'pending' THEN RETURN; END IF;
  UPDATE public.credit_reservations SET status = 'committed', updated_at = now() WHERE id = r.id;
  -- Yeni sistem: kesinti ayırma anında yapıldı; kesinleşme yalnız durumu değiştirir.
  IF r.ledger_key IS NOT NULL THEN RETURN; END IF;
  -- Eski rezervasyon (göçten önce açılmış): eski davranış.
  UPDATE public.credit_wallets SET reserved = GREATEST(reserved - r.amount, 0), updated_at = now() WHERE user_id = r.user_id;
  INSERT INTO public.credit_ledger(user_id, delta, balance_before, balance_after, entry_type, action_code, reference_id)
    VALUES (r.user_id, 0, w.balance, w.balance, 'commit', r.action_code, r.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.credit_refund(p_reservation_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r public.credit_reservations%ROWTYPE; w public.credit_wallets%ROWTYPE; paid integer; free integer;
BEGIN
  SELECT * INTO r FROM public.credit_reservations WHERE id = p_reservation_id;
  IF NOT FOUND THEN RETURN; END IF;
  -- Bütün kapanış yolları cüzdan → rezervasyon sırasıyla kilitler.
  SELECT * INTO w FROM public.credit_wallets WHERE user_id = r.user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'wallet_not_found'; END IF;
  SELECT * INTO r FROM public.credit_reservations WHERE id = p_reservation_id FOR UPDATE;
  IF r.status <> 'pending' THEN RETURN; END IF;

  -- Yeni sistem: kesinti hangi havuzdan yapıldıysa oraya birebir döner.
  IF r.ledger_key IS NOT NULL THEN
    UPDATE public.credit_reservations SET status = 'refunded', updated_at = now() WHERE id = r.id;
    PERFORM public.refund_user_credits(r.user_id, r.ledger_key, 'reservation_refund');
    RETURN;
  END IF;

  -- Eski rezervasyon (göçten önce açılmış): 20261024121000'deki gövde aynen.
  IF r.amount = 0 THEN
    UPDATE public.credit_reservations SET status = 'refunded' WHERE id = r.id;
    IF r.free_meter IS NOT NULL AND r.free_period = public.free_period_key(r.free_meter, now()) THEN
      UPDATE public.free_usage SET used = GREATEST(used - 1, 0), updated_at = now()
        WHERE user_id = r.user_id AND meter = r.free_meter AND period_key = r.free_period;
    END IF;
    IF r.free_spent > 0 THEN
      UPDATE public.admin_free_preview
        SET remaining = remaining + r.free_spent
        WHERE user_id = r.user_id
          AND period_ends_at = r.allowance_period_end
          AND now() < period_ends_at;
    END IF;
    RETURN;
  END IF;
  paid := r.amount - r.free_spent;
  free := CASE WHEN r.allowance_period_end = w.period_ends_at AND now() < w.period_ends_at THEN r.free_spent ELSE 0 END;
  UPDATE public.credit_reservations SET status = 'refunded' WHERE id = r.id;
  UPDATE public.credit_wallets SET balance = balance + paid,
    free_allowance_remaining = free_allowance_remaining + free,
    reserved = GREATEST(reserved - r.amount, 0), updated_at = now() WHERE user_id = r.user_id;
  INSERT INTO public.credit_ledger(user_id, delta, balance_before, balance_after, entry_type, action_code, reference_id, metadata)
    VALUES (r.user_id, paid + free, w.balance, w.balance + paid, 'refund', r.action_code, r.id,
      jsonb_build_object('free_restored', free, 'paid_restored', paid, 'expired_free', r.free_spent - free));
END;
$$;

REVOKE ALL ON FUNCTION public.welcome_credit_amount() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.welcome_credit_amount() TO service_role;
REVOKE ALL ON FUNCTION public.credit_expire_period(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_expire_period(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.deduct_user_credits(uuid, integer, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deduct_user_credits(uuid, integer, text, text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.refund_user_credits(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_user_credits(uuid, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.grant_welcome_credits(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_welcome_credits(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.grant_period_credits(uuid, integer, timestamptz, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_period_credits(uuid, integer, timestamptz, text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.grant_topup_credits(uuid, integer, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_topup_credits(uuid, integer, text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.credit_gift(uuid, integer, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_gift(uuid, integer, text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.credit_reserve_amount(uuid, text, integer, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_reserve_amount(uuid, text, integer, text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.credit_commit(uuid), public.credit_refund(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_commit(uuid), public.credit_refund(uuid) TO service_role;

-- 13) Planlar: paket kredisi ve yeni Ek Kredi paketleri (fiyatlar aynı) ----------------------------------------------
UPDATE public.plans SET monthly_allowance = 350, updated_at = now()
 WHERE slug = 'plus-haftalik' AND monthly_allowance IS DISTINCT FROM 350;
UPDATE public.plans SET monthly_allowance = 600, updated_at = now()
 WHERE slug IN ('plus-aylik', 'plus-yillik') AND monthly_allowance IS DISTINCT FROM 600;
UPDATE public.plans SET monthly_allowance = 2200, updated_at = now()
 WHERE slug IN ('sigma-aylik', 'sigma-yillik') AND monthly_allowance IS DISTINCT FROM 2200;
UPDATE public.plans SET active = false, updated_at = now()
 WHERE slug IN ('ek-kredi-50', 'ek-kredi-150', 'ek-kredi-400') AND active;

INSERT INTO public.plans
  (slug, name, description, price_try, credit_amount, is_premium, active,
   sort_order, billing_period, tier, period_days, monthly_allowance)
VALUES
  ('ek-kredi-200', '200 Ek Kredi', 'Süresiz; paket kredin bitince kullanılır', 19900, 200, false, true, 23, 'one_time', NULL, NULL, NULL),
  ('ek-kredi-600', '600 Ek Kredi', 'Süresiz; paket kredin bitince kullanılır', 59900, 600, false, true, 24, 'one_time', NULL, NULL, NULL)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price_try = EXCLUDED.price_try,
  credit_amount = EXCLUDED.credit_amount,
  is_premium = EXCLUDED.is_premium,
  active = EXCLUDED.active,
  sort_order = EXCLUDED.sort_order,
  billing_period = EXCLUDED.billing_period,
  updated_at = now();

-- 14) credit_rules: yönetim görünümü için kodun tarifesinin aynası. Tutarın kaynağı `src/lib/credits/config.ts`
--     (`CREDIT_COSTS`); yeni kod bu tabloyu okumaz. Bekçi `merkezi-kredi-sql.test.ts` ikisini karşılaştırır. -----------
INSERT INTO public.credit_rules (action_code, credit_cost, model_tier, description, active)
VALUES
  ('AI_CHAT_STANDARD', 1, 'standard', 'Sohbet / Eğitmene Sor mesajı (merkezi kredi: 1)', true),
  ('AI_CHAT_ADVANCED', 1, 'standard', 'Sohbet mesajı (merkezi kredi: 1)', true),
  ('AI_CHAT_PARENT', 0, 'standard', 'Eski veli sohbeti (0)', true),
  ('VOICE_TURN', 1, 'standard', 'Sesli sohbet turu (merkezi kredi: sohbet gibi 1)', true),
  ('AUDIO_SYNTHESIZE', 1, 'standard', 'Öğretmen yanıtını sesli okuma (merkezi kredi: yanıt başına 1)', true),
  ('IMAGE_SOLUTION', 2, 'standard', 'Soru çözümü (merkezi kredi: soru başına 2)', true),
  ('DOCUMENT_UPLOAD', 2, 'standard', 'Belge yükleme, ders yolu dahil: 1–10 sayfa 2, 11–50 sayfa 5, 51–150 sayfa 10', true),
  ('DOCUMENT_PAGE_PROCESS', 2, 'standard', 'Eski belge kodu; merkezi kredide kademeli (DOCUMENT_UPLOAD)', true),
  ('DOCUMENT_SCAN_PAGE', 0, 'standard', 'Eski taranmış sayfa kodu; kademeye dahil (0)', true),
  ('ROADMAP_CREATE', 2, 'standard', 'Belgesiz ders yolu planı (merkezi kredi: 2)', true),
  ('FLASHCARD_GENERATE', 3, 'standard', 'Bilgi Kartları (merkezi kredi: 3)', true),
  ('TRUE_FALSE_GENERATE', 3, 'standard', 'Doğru / Yanlış (merkezi kredi: 3)', true),
  ('CRAM_SHEET_GENERATE', 3, 'standard', 'Sınav Sabahı Kağıdı (merkezi kredi: 3)', true),
  ('SPACED_REVIEW_GENERATE', 3, 'standard', 'Kartlarla tekrar (merkezi kredi: 3)', true),
  ('QUIZ_GENERATE', 4, 'standard', 'Konu Testi (merkezi kredi: 4)', true),
  ('ORAL_EXAM_GENERATE', 4, 'standard', 'Sözlü Sınav / Anlatarak Öğren (merkezi kredi: 4)', true),
  ('DUEL_GENERATE', 4, 'standard', 'Düello kurma (merkezi kredi: 4)', true),
  ('PRACTICE_SET_GENERATE', 4, 'standard', 'Soru-Cevap, odaklı pratik, son kontrol, zayıf nokta, tanı (merkezi kredi: 4)', true),
  ('STUDY_PLAN_GENERATE', 5, 'standard', 'Ders + Canlı Defter (merkezi kredi: 5)', true),
  ('DOCUMENT_SUPPLEMENT_GENERATE', 5, 'standard', 'Belgeden ünite eki (merkezi kredi: ders gibi 5)', true),
  ('POOL_LESSON_VIEW', 5, 'standard', 'Hazır müfredat dersi (merkezi kredi: ders gibi 5)', true),
  ('POOL_CARDS', 3, 'standard', 'Hazır müfredat kartları (merkezi kredi: 3)', true),
  ('POOL_QUIZ', 4, 'standard', 'Hazır müfredat testi (merkezi kredi: 4)', true),
  ('STEP_REEXPLAIN', 1, 'standard', 'Adımı farklı anlat (merkezi kredi: 1)', true),
  ('SKETCH_VIDEO_GENERATE', 8, 'standard', '1 Dk Çizimli Video (merkezi kredi: 8)', true),
  ('PRACTICE_EXAM_GENERATE', 12, 'standard', 'Yazılı Deneme, notlandırma dahil (merkezi kredi: 12)', true),
  ('PRACTICE_EXAM_GRADE', 0, 'standard', 'Deneme notlandırma (başlangıç ücretine dahil, 0)', true),
  ('PODCAST_GENERATE', 15, 'standard', 'Podcast, sesi dahil (merkezi kredi: 15)', true),
  ('REALTIME_VOICE_MINUTE', 15, 'standard', 'Canlı Sesli Öğretmen (merkezi kredi: dakika başına 15)', true),
  ('VIDEO_GENERATE', 20, 'standard', 'Resimli Video ders (merkezi kredi: 20)', true),
  ('EXPORT_PDF', 0, 'standard', 'Dışa aktarma (0)', true)
ON CONFLICT (action_code) DO UPDATE
  SET credit_cost = EXCLUDED.credit_cost,
      description = EXCLUDED.description,
      active = true,
      updated_at = now();

-- 15) PayTR geri çağrısı: abonelik → grant_period_credits, Ek Kredi → grant_topup_credits (aynı imza; geri kalan
--     akış 20261115120000'deki gibi). ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.finalize_paytr_payment(p_merchant_oid text, p_payload_hash text, p_status text, p_raw_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_event public.payment_webhook_events%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_wallet public.credit_wallets%ROWTYPE;
  v_beneficiary uuid;
  v_credit integer := 0;
  v_is_subscription boolean := false;
  v_period_days integer := 30;
  v_monthly_allowance integer := 400;
  v_billing_period text := 'monthly';
  v_period_end timestamptz;
  v_subscription_id uuid;
  v_balance integer;
BEGIN
  -- PayTR says duplicate detection is based on merchant_oid. The transaction
  -- lock also serializes two callbacks whose payload hashes differ.
  PERFORM pg_advisory_xact_lock(hashtext(p_merchant_oid));

  IF EXISTS (
    SELECT 1 FROM public.payment_webhook_events
     WHERE merchant_oid = p_merchant_oid AND processed_at IS NOT NULL
  ) THEN
    RETURN jsonb_build_object('result', 'already_processed');
  END IF;

  INSERT INTO public.payment_webhook_events (
    merchant_oid, payload_hash, status, raw_payload, processed_at
  )
  VALUES (p_merchant_oid, p_payload_hash, p_status, p_raw_payload, NULL)
  ON CONFLICT (payload_hash) DO NOTHING;

  SELECT * INTO v_event
    FROM public.payment_webhook_events
   WHERE payload_hash = p_payload_hash
   FOR UPDATE;

  IF v_event.id IS NULL THEN
    RAISE EXCEPTION 'webhook_event_missing';
  END IF;
  IF v_event.processed_at IS NOT NULL THEN
    RETURN jsonb_build_object('result', 'already_processed');
  END IF;

  SELECT * INTO v_payment
    FROM public.payments
   WHERE merchant_oid = p_merchant_oid
   FOR UPDATE;

  IF v_payment.id IS NULL THEN
    RAISE EXCEPTION 'payment_not_found';
  END IF;

  IF p_status <> 'success' THEN
    UPDATE public.payments
       SET status = 'failed', updated_at = now()
     WHERE id = v_payment.id AND status <> 'paid';
    UPDATE public.payment_webhook_events
       SET processed_at = now()
     WHERE id = v_event.id;
    RETURN jsonb_build_object('result', 'failed', 'payment_id', v_payment.id);
  END IF;

  IF v_payment.status = 'paid' THEN
    UPDATE public.payment_webhook_events
       SET processed_at = now()
     WHERE id = v_event.id;
    RETURN jsonb_build_object('result', 'already_paid', 'payment_id', v_payment.id);
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE id = v_payment.plan_id;
  IF v_plan.id IS NULL THEN
    RAISE EXCEPTION 'plan_not_found';
  END IF;

  v_beneficiary := COALESCE(v_payment.beneficiary_user_id, v_payment.user_id);
  v_credit := GREATEST(COALESCE(v_plan.credit_amount, 0), 0);
  v_is_subscription := COALESCE(v_plan.is_premium, false)
    OR lower(COALESCE(v_plan.tier, '')) IN ('plus', 'sigma');
  v_period_days := COALESCE(NULLIF(to_jsonb(v_plan)->>'period_days', '')::integer, 30);
  v_monthly_allowance := COALESCE(
    NULLIF(to_jsonb(v_plan)->>'monthly_allowance', '')::integer,
    400
  );
  v_billing_period := COALESCE(
    NULLIF(to_jsonb(v_plan)->>'billing_period', ''),
    'monthly'
  );

  -- Merkezi kredi (3 Aralık 2026): tek seferlik Ek Kredi paketi süresiz havuza; sipariş numarasıyla tek kez.
  IF v_credit > 0 AND NOT v_is_subscription THEN
    PERFORM public.grant_topup_credits(
      v_beneficiary, v_credit, 'paytr:' || p_merchant_oid,
      jsonb_build_object('merchant_oid', p_merchant_oid, 'plan', v_plan.slug, 'paid_by', v_payment.user_id,
        'beneficiary', v_beneficiary, 'payment_id', v_payment.id)
    );
  END IF;

  IF v_is_subscription THEN
    SELECT id INTO v_subscription_id
      FROM public.subscriptions
     WHERE user_id = v_beneficiary AND status = 'active'
     ORDER BY current_period_end DESC NULLS LAST, updated_at DESC
     LIMIT 1
     FOR UPDATE;

    IF v_subscription_id IS NOT NULL THEN
      UPDATE public.subscriptions
         SET plan_id = v_payment.plan_id,
             current_period_end = GREATEST(COALESCE(current_period_end, now()), now())
               + make_interval(days => v_period_days),
             current_period_start = COALESCE(current_period_start, now()),
             billing_period = v_billing_period,
             cancel_at_period_end = false,
             renewal_reminder_sent_at = NULL,
             expired_notified_at = NULL,
             updated_at = now()
       WHERE id = v_subscription_id
       RETURNING current_period_end INTO v_period_end;
    ELSE
      SELECT id INTO v_subscription_id
        FROM public.subscriptions
       WHERE user_id = v_beneficiary
       ORDER BY updated_at DESC
       LIMIT 1
       FOR UPDATE;

      v_period_end := now() + make_interval(days => v_period_days);
      IF v_subscription_id IS NOT NULL THEN
        UPDATE public.subscriptions
           SET plan_id = v_payment.plan_id,
               status = 'active',
               current_period_start = now(),
               current_period_end = v_period_end,
               billing_period = v_billing_period,
               cancel_at_period_end = false,
               renewal_reminder_sent_at = NULL,
               expired_notified_at = NULL,
               updated_at = now()
         WHERE id = v_subscription_id;
      ELSE
        INSERT INTO public.subscriptions (
          user_id, plan_id, status, current_period_start, current_period_end,
          billing_period, cancel_at_period_end
        ) VALUES (
          v_beneficiary, v_payment.plan_id, 'active', now(), v_period_end,
          v_billing_period, false
        );
      END IF;
    END IF;

    -- Merkezi kredi (3 Aralık 2026): Paket Kredisi abonelik bitişine kadar; yeni paket havuzu yeniler, Ek Kredi'ye
    -- dokunmaz. Sipariş numarasıyla tek kez.
    PERFORM public.grant_period_credits(
      v_beneficiary, v_monthly_allowance, v_period_end, 'paytr:' || p_merchant_oid,
      jsonb_build_object('merchant_oid', p_merchant_oid, 'plan', v_plan.slug, 'paid_by', v_payment.user_id,
        'beneficiary', v_beneficiary, 'payment_id', v_payment.id)
    );
  END IF;

  UPDATE public.payments
     SET status = 'paid', updated_at = now()
   WHERE id = v_payment.id;

  IF v_beneficiary = v_payment.user_id THEN
    INSERT INTO public.notifications (user_id, title, body)
    VALUES (
      v_payment.user_id,
      CASE WHEN v_is_subscription THEN v_plan.name || ' aboneliğin açıldı'
           ELSE 'Kredi yüklendi' END,
      CASE WHEN v_is_subscription THEN v_plan.name || ' hesabına tanımlandı: ' || v_monthly_allowance || ' Paket Kredisi.'
           ELSE v_credit || ' Ek Kredi hesabına tanımlandı (süresiz).' END
    );
  ELSE
    INSERT INTO public.notifications (user_id, title, body)
    VALUES
      (v_beneficiary,
       CASE WHEN v_is_subscription THEN 'Aboneliğin açıldı' ELSE 'Kredi yüklendi' END,
       v_plan.name || ' velin tarafından hesabına tanımlandı.'),
      (v_payment.user_id, 'Ödeme tamamlandı',
       v_plan.name || ' öğrencinin hesabına tanımlandı.');

    UPDATE public.parent_payment_requests
       SET status = 'paid', resolved_at = now()
     WHERE student_id = v_beneficiary AND status = 'pending';
  END IF;

  UPDATE public.payment_webhook_events
     SET processed_at = now()
   WHERE id = v_event.id;

  RETURN jsonb_build_object(
    'result', 'completed',
    'payment_id', v_payment.id,
    'payer_id', v_payment.user_id,
    'beneficiary_id', v_beneficiary,
    'credits', v_credit,
    'period_credits', CASE WHEN v_is_subscription THEN v_monthly_allowance ELSE 0 END,
    'period_end', v_period_end
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.finalize_paytr_payment(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_paytr_payment(text, text, text, jsonb) TO service_role;

-- 16) Davet hediyesi (Burhan'ın kararı, 3 Aralık 2026): iki tarafa 25 Ek Kredi; kurallar 20261107150000'deki gibi. -----
CREATE OR REPLACE FUNCTION public.grant_referral_gift(p_user_id uuid)
RETURNS void AS $BODY$
DECLARE
  v_inviter uuid;
  v_gift integer := 25;
  v_verified boolean;
  v_email text;
  v_created timestamptz;
  v_inviter_email text;
  v_enabled boolean;
  v_cap integer;
  v_day date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
  v_slot integer;
  v_inviter_gifted boolean := false;
BEGIN
  SELECT referred_by INTO v_inviter FROM public.profiles WHERE id = p_user_id;
  IF v_inviter IS NULL OR v_inviter = p_user_id THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.credit_ledger WHERE user_id = p_user_id AND idempotency_key = 'referral-gift:' || p_user_id::text) THEN
    RETURN;
  END IF;
  BEGIN
    v_verified := public.account_verified(p_user_id);
  EXCEPTION WHEN OTHERS THEN
    RETURN;
  END;
  IF NOT COALESCE(v_verified, false) THEN RETURN; END IF;
  -- Aynı posta kutusu (31 Ekim 2026): davetli davet edenin kutusunun başka yazımıysa ya da kutunun daha önce açılmış
  -- başka bir hesabı varsa hediye yok. Kutunun ilk hesabı hediyesini alabilir.
  SELECT u.email, u.created_at INTO v_email, v_created FROM auth.users u WHERE u.id = p_user_id;
  SELECT u.email INTO v_inviter_email FROM auth.users u WHERE u.id = v_inviter;
  IF v_email IS NOT NULL THEN
    IF v_inviter_email IS NOT NULL AND public.normalize_email(v_email) = public.normalize_email(v_inviter_email) THEN
      RETURN;
    END IF;
    IF EXISTS (
      SELECT 1 FROM auth.users u
      WHERE u.id <> p_user_id
        AND u.email IS NOT NULL
        AND (v_created IS NULL OR u.created_at < v_created)
        AND public.normalize_email(u.email) = public.normalize_email(v_email)
    ) THEN
      RETURN;
    END IF;
  END IF;

  -- Kapatma anahtarı ve günlük tavan (7 Kasım 2026). Anahtar satırı yoksa açık, tavan 150; okunamazsa varsayılan.
  BEGIN
    SELECT f.enabled, NULLIF(f.metadata ->> 'daily_cap', '')::integer
      INTO v_enabled, v_cap
      FROM public.feature_flags f WHERE f.key = 'referral_gifts';
    IF NOT FOUND THEN v_enabled := true; v_cap := 150; END IF;
  EXCEPTION WHEN OTHERS THEN
    v_enabled := true; v_cap := 150;
  END;
  v_enabled := COALESCE(v_enabled, true);
  v_cap := COALESCE(v_cap, 150);
  IF NOT v_enabled OR v_cap < 1 THEN RETURN; END IF;

  -- Hediyeden önce iki cüzdan birden, kimlik sırasıyla kilitlenir. Karşılıklı davette (A'yı B, B'yi A
  -- davet etmiş; kayıt yalnız kendini davet etmeyi engelliyor) ikisi aynı anda ilk işini yapınca her işlem
  -- önce kendi cüzdanını, sonra ötekini kilitleseydi birbirini beklerdi (40P01, istek düşer); sabit sırada
  -- ikincisi birincinin bitmesini bekler. Davet edenin sayımı da bu kilidin altında: aynı anda ilk işini
  -- yapan iki davetli 3 sınırını aşamaz (ikincisi kilidi bekler, sayım birincinin yazdığı satırı görür).
  -- credit_gift aynı satırları yeniden kilitler; aynı işlemde bu bekletmez.
  PERFORM 1 FROM public.credit_wallets WHERE user_id IN (p_user_id, v_inviter) ORDER BY user_id FOR UPDATE;

  -- Günün bir yuvası (tek satırlık sayaç; tavan doluysa güncelleme olmaz, yuva gelmez). Cüzdan kilidinden sonra:
  -- bütün hediye işlemleri aynı sırayı izler.
  INSERT INTO public.referral_gift_days (day, gifts) VALUES (v_day, 1)
  ON CONFLICT (day) DO UPDATE SET gifts = public.referral_gift_days.gifts + 1
    WHERE public.referral_gift_days.gifts < v_cap
  RETURNING gifts INTO v_slot;
  IF v_slot IS NULL THEN RETURN; END IF;

  PERFORM public.credit_gift(p_user_id, v_gift, 'referral-gift:' || p_user_id::text,
    jsonb_build_object('reason', 'referral', 'side', 'invitee', 'inviter', v_inviter));
  IF (SELECT count(*) FROM public.credit_ledger WHERE user_id = v_inviter AND idempotency_key LIKE 'referral-gift-inviter:%') < 3 THEN
    PERFORM public.credit_gift(v_inviter, v_gift, 'referral-gift-inviter:' || p_user_id::text,
      jsonb_build_object('reason', 'referral', 'side', 'inviter', 'invitee', p_user_id));
    v_inviter_gifted := true;
  END IF;

  -- Uygulama içi bildirim (iki taraf). Düşse de hediye yazılmış kalır: bildirim hiçbir zaman işi düşürmez.
  BEGIN
    INSERT INTO public.notifications (user_id, title, body)
    VALUES (p_user_id, 'Davet hediyen yazıldı', '25 Ek Kredi hesabına eklendi.');
    IF v_inviter_gifted THEN
      INSERT INTO public.notifications (user_id, title, body)
      VALUES (v_inviter, 'Arkadaşın ilk çalışmasını yaptı', 'Davet hediyen yazıldı: 25 Ek Kredi hesabına eklendi.');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
END;
$BODY$ LANGUAGE plpgsql SECURITY DEFINER;
ALTER FUNCTION public.grant_referral_gift(uuid) SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.grant_referral_gift(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_referral_gift(uuid) TO service_role;

-- 17) Sınıf klonu ödülü (Burhan'ın kararı): 10 Ek Kredi; kurallar 20261120160000'deki gibi. -------------------------
CREATE OR REPLACE FUNCTION public.claim_clone_referral_reward(p_clone_prep uuid)
RETURNS jsonb AS $BODY$
DECLARE
  v_amount constant integer := 10;
  v_cap constant integer := 5;
  v_referral_cap constant integer := 3;
  v_friend uuid;
  v_source uuid;
  v_clone_ip text;
  v_referrer uuid;
  v_share_ip text;
  v_verified boolean;
  v_friend_email text;
  v_referrer_email text;
  v_referred_by uuid;
  v_month text := to_char((now() AT TIME ZONE 'UTC') + interval '3 hours', 'YYYY-MM');
  v_day text := to_char((now() AT TIME ZONE 'UTC') + interval '3 hours', 'YYYY-MM-DD');
  v_ip_daily_cap constant integer := 3;
  v_count integer;
BEGIN
  SELECT p.user_id, p.cloned_from_prep_id, p.share_ip_hash
    INTO v_friend, v_source, v_clone_ip
    FROM public.exam_preps p WHERE p.id = p_clone_prep;
  IF v_friend IS NULL OR v_source IS NULL THEN
    RETURN jsonb_build_object('status', 'not_clone');
  END IF;

  SELECT p.user_id, p.share_ip_hash INTO v_referrer, v_share_ip
    FROM public.exam_preps p WHERE p.id = v_source;
  IF v_referrer IS NULL THEN
    RETURN jsonb_build_object('status', 'source_missing');
  END IF;
  IF v_referrer = v_friend THEN
    RETURN jsonb_build_object('status', 'self');
  END IF;
  IF EXISTS (SELECT 1 FROM public.referral_credit_rewards r WHERE r.referred_user_id = v_friend) THEN
    RETURN jsonb_build_object('status', 'already_rewarded');
  END IF;

  -- Doğrulanmış hesap (davet hediyesiyle aynı kural: tek kullanımlık adres ve doğrulanmamış e-posta ödül kazanmaz).
  BEGIN
    v_verified := public.account_verified(v_friend);
  EXCEPTION WHEN OTHERS THEN
    v_verified := false;
  END;
  IF NOT COALESCE(v_verified, false) THEN
    RETURN jsonb_build_object('status', 'unverified');
  END IF;

  -- Aynı posta kutusu: Gmail noktası, +etiket ve googlemail aynı kutudur.
  SELECT u.email INTO v_friend_email FROM auth.users u WHERE u.id = v_friend;
  SELECT u.email INTO v_referrer_email FROM auth.users u WHERE u.id = v_referrer;
  IF v_friend_email IS NOT NULL AND v_referrer_email IS NOT NULL
     AND public.normalize_email(v_friend_email) = public.normalize_email(v_referrer_email) THEN
    RETURN jsonb_build_object('status', 'same_email');
  END IF;

  -- Faz 8 (20 Kasım 2026, ürün sahibinin kararı): aynı IP artık kendi başına engel değil (aynı yurt/okul Wi-Fi'ındaki
  -- gerçek sınıf arkadaşları engelleniyordu). Yerine aynı IP'den (klonlayan isteğin özeti) İstanbul gününde en çok 3
  -- ödül; aşağıda paylaşanın kilidinden sonra, IP'nin kendi kilidi altında sayılır.

  -- Kilit: iki cüzdan kimlik sırasıyla (grant_referral_gift ile aynı sıra; karşılıklı beklemede kilitlenme olmaz),
  -- sonra paylaşanın danışma kilidi. Aynı paylaşanın iki arkadaşı aynı anda bitirse de aylık tavan aşılmaz; davet
  -- hediyesi de bu kilidin altında okunur.
  PERFORM 1 FROM public.credit_wallets w WHERE w.user_id IN (v_friend, v_referrer) ORDER BY w.user_id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM public.credit_wallets w WHERE w.user_id = v_referrer) THEN
    RETURN jsonb_build_object('status', 'wallet_missing');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('clone_referral_reward:' || v_referrer::text));

  -- Çift başına tek ödül. 90'lık davet hediyesi bu arkadaş için paylaşana yazıldıysa +50 yok.
  IF EXISTS (
    SELECT 1 FROM public.credit_ledger l
     WHERE l.user_id = v_referrer AND l.idempotency_key = 'referral-gift-inviter:' || v_friend::text
  ) THEN
    RETURN jsonb_build_object('status', 'referral_gift');
  END IF;
  -- Davet programı çifti hâlâ kapsıyorsa (arkadaş paylaşanın koduyla gelmiş, paylaşanın davet hakkı dolmamış) 90'lık
  -- hediye arkadaşın sıradaki çalışmasında yazılacak: +50 verilmez (yoksa aynı çift iki ödül alırdı).
  SELECT pr.referred_by INTO v_referred_by FROM public.profiles pr WHERE pr.id = v_friend;
  IF v_referred_by IS NOT NULL AND v_referred_by = v_referrer AND (
    SELECT count(*) FROM public.credit_ledger l
     WHERE l.user_id = v_referrer AND l.idempotency_key LIKE 'referral-gift-inviter:%'
  ) < v_referral_cap THEN
    RETURN jsonb_build_object('status', 'referral_gift');
  END IF;

  -- Aynı IP'den günlük tavan (İstanbul günü). Farklı paylaşanlara giden ödüller aynı IP'den aynı anda gelebilir: IP'nin
  -- kendi danışma kilidi sayımı ve yazımı sıraya koyar. IP özeti yoksa (eski klon) bu sınır uygulanmaz.
  IF v_clone_ip IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('clone_referral_reward_ip:' || v_clone_ip));
    IF (
      SELECT count(*) FROM public.referral_credit_rewards r
       WHERE r.referred_ip_hash = v_clone_ip
         AND to_char((r.created_at AT TIME ZONE 'UTC') + interval '3 hours', 'YYYY-MM-DD') = v_day
    ) >= v_ip_daily_cap THEN
      RETURN jsonb_build_object('status', 'ip_daily_cap');
    END IF;
  END IF;

  -- Aylık tavan (İstanbul ayı, sabit UTC+3).
  SELECT count(*) INTO v_count FROM public.referral_credit_rewards r
   WHERE r.referrer_user_id = v_referrer
     AND to_char((r.created_at AT TIME ZONE 'UTC') + interval '3 hours', 'YYYY-MM') = v_month;
  IF v_count >= v_cap THEN
    RETURN jsonb_build_object('status', 'monthly_cap');
  END IF;

  -- Kayıt ve hediye birlikte: biri düşerse ikisi de geri alınır (blok kendi kayıt noktasıdır).
  BEGIN
    INSERT INTO public.referral_credit_rewards (referrer_user_id, referred_user_id, prep_id, credits_awarded, referred_ip_hash)
    VALUES (v_referrer, v_friend, p_clone_prep, v_amount, v_clone_ip);
    IF NOT public.credit_gift(
      v_referrer, v_amount, 'clone-referral:' || v_friend::text,
      jsonb_build_object('reason', 'clone_referral', 'side', 'sharer', 'referred', v_friend, 'prep', p_clone_prep)
    ) THEN
      RAISE EXCEPTION 'clone_reward_gift_failed';
    END IF;
  EXCEPTION
    WHEN unique_violation THEN
      RETURN jsonb_build_object('status', 'already_rewarded');
    WHEN raise_exception THEN
      RETURN jsonb_build_object('status', 'gift_failed');
  END;

  RETURN jsonb_build_object('status', 'granted', 'referrer', v_referrer, 'credits', v_amount);
END;
$BODY$ LANGUAGE plpgsql SECURITY DEFINER;
ALTER FUNCTION public.claim_clone_referral_reward(uuid) SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.claim_clone_referral_reward(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_clone_referral_reward(uuid) TO service_role;

-- 18) Kod kullanımı: deneme günleri Paket Kredisi (600 × gün / 30), hediye Ek Kredi. ---------------------------------
CREATE OR REPLACE FUNCTION public.redeem_promo_code(p_user_id uuid, p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text := upper(btrim(COALESCE(p_code, '')));
  v_promo public.promo_codes%ROWTYPE;
  v_plan_id uuid;
  v_plan_allowance integer;
  v_sub_id uuid;
  v_end timestamptz;
  v_allowance integer;
  v_balance integer;
BEGIN
  IF p_user_id IS NULL OR v_code = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_code');
  END IF;

  SELECT * INTO v_promo FROM public.promo_codes WHERE code = v_code FOR UPDATE;
  IF NOT FOUND OR NOT v_promo.active THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_code');
  END IF;
  IF v_promo.expires_at IS NOT NULL AND v_promo.expires_at <= now() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'expired');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.promo_redemptions
     WHERE promo_code_id = v_promo.id AND user_id = p_user_id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_redeemed');
  END IF;
  IF v_promo.max_redemptions IS NOT NULL
     AND v_promo.redemption_count >= v_promo.max_redemptions THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'used_up');
  END IF;

  IF v_promo.plus_days IS NOT NULL THEN
    -- Bir hesap Plus denemesini bir kez alır; ikinci kodla deneme uzatılmaz.
    IF EXISTS (
      SELECT 1
        FROM public.promo_redemptions r
        JOIN public.promo_codes c ON c.id = r.promo_code_id
       WHERE r.user_id = p_user_id AND c.plus_days IS NOT NULL
    ) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'trial_used');
    END IF;
    -- Ücretli Plus/Sigma'sı süren öğrenciye deneme açılmaz (ödediği dönem ezilmesin).
    IF EXISTS (
      SELECT 1
        FROM public.subscriptions s
        JOIN public.plans pl ON pl.id = s.plan_id
       WHERE s.user_id = p_user_id
         AND s.status = 'active'
         AND pl.is_premium
         AND (s.current_period_end IS NULL OR s.current_period_end > now())
    ) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'already_premium');
    END IF;

    SELECT id, COALESCE(monthly_allowance, 600)
      INTO v_plan_id, v_plan_allowance
      FROM public.plans
     WHERE slug = 'plus-aylik'
     LIMIT 1;
    IF v_plan_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'plan_missing');
    END IF;

    v_end := now() + make_interval(days => v_promo.plus_days);
    -- Aylık Plus hakkı gün sayısıyla orantılı (14 gün = 7.200 × 14 / 30 = 3.360).
    v_allowance := GREATEST(1, round(v_plan_allowance * v_promo.plus_days / 30.0))::integer;

    -- Kullanıcı başına tek etkin abonelik (subscriptions_one_active_per_user): önce
    -- süresi geçmiş ama henüz kapanmamış satır, yoksa en son satır güncellenir.
    SELECT id INTO v_sub_id
      FROM public.subscriptions
     WHERE user_id = p_user_id
     ORDER BY (status = 'active') DESC, updated_at DESC
     LIMIT 1
     FOR UPDATE;

    IF v_sub_id IS NOT NULL THEN
      UPDATE public.subscriptions
         SET plan_id = v_plan_id,
             status = 'active',
             current_period_start = now(),
             current_period_end = v_end,
             billing_period = 'monthly',
             cancel_at_period_end = false,
             auto_renew = false,
             renewal_reminder_sent_at = NULL,
             expired_notified_at = NULL,
             trial_until = v_end,
             updated_at = now()
       WHERE id = v_sub_id;
    ELSE
      INSERT INTO public.subscriptions (
        user_id, plan_id, status, current_period_start, current_period_end,
        billing_period, cancel_at_period_end, trial_until
      ) VALUES (
        p_user_id, v_plan_id, 'active', now(), v_end, 'monthly', false, v_end
      );
    END IF;

    -- Merkezi kredi (3 Aralık 2026): deneme günleriyle orantılı Paket Kredisi, deneme bitince süresi dolar.
    PERFORM public.grant_period_credits(
      p_user_id, v_allowance, v_end, 'promo-trial:' || v_promo.id::text || ':' || p_user_id::text,
      jsonb_build_object('reason', 'promo_trial', 'code', v_promo.code, 'days', v_promo.plus_days)
    );
  END IF;

  -- Merkezi kredi (3 Aralık 2026): kodun hediyesi süresiz Ek Kredi.
  IF COALESCE(v_promo.credit_amount, 0) > 0 THEN
    PERFORM public.grant_topup_credits(
      p_user_id, v_promo.credit_amount, 'promo:' || v_promo.id::text,
      jsonb_build_object('reason', 'promo_code', 'code', v_promo.code)
    );
  END IF;

  INSERT INTO public.promo_redemptions (promo_code_id, user_id)
  VALUES (v_promo.id, p_user_id);

  UPDATE public.promo_codes
     SET redemption_count = redemption_count + 1
   WHERE id = v_promo.id;

  INSERT INTO public.notifications (user_id, title, body)
  VALUES (
    p_user_id,
    CASE WHEN v_promo.plus_days IS NOT NULL THEN 'Plus denemen açıldı' ELSE 'Kod kullanıldı' END,
    CASE WHEN v_promo.plus_days IS NOT NULL
         THEN v_promo.plus_days || ' gün Plus senin: '
              || to_char(v_end AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY')
              || ' tarihine kadar. Bitince ücretsiz hesapla devam edersin; ücret alınmaz.'
         ELSE v_promo.credit_amount || ' Ek Kredi hesabına eklendi.' END
  );

  RETURN jsonb_build_object(
    'ok', true,
    'plusDays', v_promo.plus_days,
    'plusUntil', v_end,
    'credits', COALESCE(v_promo.credit_amount, 0)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.redeem_promo_code(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_promo_code(uuid, text) TO service_role;

-- 18b) Ödeme iadesi (yönetimden ya da PayTR'den): ödemenin yazdığı kredi kendi havuzundan geri alınır. Eski gövde
--     (20260928030000) eski `balance` sütununu ve `pay_<sipariş>` satın alma satırını okuyordu; yeni hak yazımları
--     (`paytr:<sipariş>`) görülmediği için iadede hiç kredi geri alınmıyordu. İmza, kilit ve akış aynı. ----------
CREATE OR REPLACE FUNCTION public.apply_payment_refund(
  p_payment_id uuid,
  p_refund_kurus integer,
  p_provider_ref text,
  p_source text,
  p_actor_id uuid DEFAULT NULL,
  p_note text DEFAULT NULL,
  p_pending_refund_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $BODY$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_wallet public.credit_wallets%ROWTYPE;
  v_beneficiary uuid;
  v_merchant_oid text;
  v_purchased integer := 0;
  v_already_refunded integer := 0;
  v_already_reversed integer := 0;
  v_refund_kurus integer;
  v_is_full boolean := false;
  v_is_subscription boolean := false;
  v_touch_subscription boolean := true;
  v_to_reverse integer := 0;
  v_reversed integer := 0;
  v_unrecovered integer := 0;
  v_period_days integer := 30;
  v_cancel_sub boolean := false;
  v_shrink_end timestamptz := NULL;
  v_new_end timestamptz;
  v_sub_id uuid;
  v_sub_end timestamptz;
  v_reason jsonb;
  v_refund_id uuid;
  v_existing_ledger integer;
  v_idempotency_key text;
  v_plan_name text;
  v_grant_type text;
  v_pool_available integer := 0;
  v_total_before integer := 0;
BEGIN
  IF p_payment_id IS NULL OR p_provider_ref IS NULL OR length(trim(p_provider_ref)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'missing_args');
  END IF;
  IF p_refund_kurus IS NULL OR p_refund_kurus <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_amount');
  END IF;

  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'payment_not_found');
  END IF;

  v_merchant_oid := v_payment.merchant_oid;
  PERFORM pg_advisory_xact_lock(hashtext(COALESCE(v_merchant_oid, p_payment_id::text)));

  -- jsonb operatörleri (LIKE '"ref":"' ASLA — jsonb::text boşluklu render eder)
  IF EXISTS (
    SELECT 1 FROM public.refunds r
     WHERE r.payment_id = p_payment_id
       AND r.reason LIKE '{%'
       AND (r.reason::jsonb->>'kind') = 'payment_refund'
       AND (r.reason::jsonb->>'ref') = p_provider_ref
       AND (r.reason::jsonb->>'state') = 'applied'
  ) THEN
    RETURN jsonb_build_object(
      'ok', true,
      'noop', true,
      'result', 'already_applied'
    );
  END IF;

  v_beneficiary := COALESCE(v_payment.beneficiary_user_id, v_payment.user_id);

  IF v_payment.plan_id IS NOT NULL THEN
    SELECT * INTO v_plan FROM public.plans WHERE id = v_payment.plan_id;
  END IF;

  v_is_subscription := COALESCE(v_plan.is_premium, false)
    OR lower(COALESCE(v_plan.tier, '')) IN ('plus', 'sigma');
  v_period_days := COALESCE(NULLIF(to_jsonb(v_plan)->>'period_days', '')::integer, 30);
  v_plan_name := COALESCE(v_plan.name, 'Üyelik');

  -- Merkezi Kredi: ödemenin yazdığı kredi `paytr:<sipariş>` anahtarlı hak satırından (Paket Kredisi ya da Ek Kredi);
  -- geri alınacak havuz satırın türünden. Göçten önceki ödemelerde `pay_<sipariş>` satın alma satırı; havuz planın
  -- türünden (abonelik Paket Kredisi, değilse Ek Kredi).
  SELECT COALESCE(amount, delta, 0), entry_type INTO v_purchased, v_grant_type
    FROM public.credit_ledger
   WHERE user_id = v_beneficiary
     AND idempotency_key = 'paytr:' || v_merchant_oid
     AND entry_type IN ('period_grant', 'topup_grant')
   LIMIT 1;
  IF v_grant_type IS NULL THEN
    SELECT COALESCE(delta, 0) INTO v_purchased
      FROM public.credit_ledger
     WHERE user_id = v_beneficiary
       AND idempotency_key = 'pay_' || v_merchant_oid
       AND entry_type = 'purchase'
     LIMIT 1;
    v_grant_type := CASE WHEN v_is_subscription THEN 'period_grant' ELSE 'topup_grant' END;
  END IF;
  v_purchased := GREATEST(COALESCE(v_purchased, 0), 0);

  -- Yalnızca applied satırları topla (kilidin altında)
  SELECT
    COALESCE(SUM(r.amount_try), 0),
    COALESCE(SUM(GREATEST(COALESCE((r.reason::jsonb->>'reversed')::integer, 0), 0)), 0)
    INTO v_already_refunded, v_already_reversed
  FROM public.refunds r
  WHERE r.payment_id = p_payment_id
    AND (
      (r.reason LIKE '{%' AND (r.reason::jsonb->>'state') = 'applied')
      OR (r.reason IS NULL OR r.reason NOT LIKE '{%')
    );

  -- B5: eski refunded + refunds yok → aboneliğe dokunma
  IF v_payment.status = 'refunded' AND v_already_refunded = 0 THEN
    v_touch_subscription := false;
  END IF;

  v_refund_kurus := LEAST(p_refund_kurus, GREATEST(v_payment.amount_try - v_already_refunded, 0));
  IF v_refund_kurus <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'nothing_to_refund');
  END IF;

  v_is_full := (v_already_refunded + v_refund_kurus) >= v_payment.amount_try;
  v_to_reverse := CASE
    WHEN v_payment.amount_try > 0 THEN
      LEAST(
        floor((v_purchased::numeric * v_refund_kurus) / v_payment.amount_try)::integer,
        GREATEST(v_purchased - v_already_reversed, 0)
      )
    ELSE 0
  END;

  SELECT * INTO v_wallet
    FROM public.credit_wallets
   WHERE user_id = v_beneficiary
   FOR UPDATE;

  -- Geri alma yalnız ödemenin yazdığı havuzdan: Paket Kredisi (süresi dolmamışsa) ya da Ek Kredi. Harcanmış kısım
  -- geri alınamaz (`unrecovered`); bakiye eksiye düşmez.
  v_pool_available := CASE
    WHEN v_grant_type = 'period_grant' THEN
      CASE WHEN v_wallet.period_expires_at IS NOT NULL AND v_wallet.period_expires_at > now()
        THEN GREATEST(COALESCE(v_wallet.period_credits, 0), 0) ELSE 0 END
    ELSE GREATEST(COALESCE(v_wallet.bonus_topup_credits, 0), 0)
  END;
  v_total_before := GREATEST(COALESCE(v_wallet.period_credits, 0), 0) + GREATEST(COALESCE(v_wallet.bonus_topup_credits, 0), 0);
  v_reversed := LEAST(v_to_reverse, v_pool_available);
  v_unrecovered := v_to_reverse - v_reversed;

  IF v_is_subscription AND v_is_full AND v_touch_subscription THEN
    SELECT id, current_period_end INTO v_sub_id, v_sub_end
      FROM public.subscriptions
     WHERE user_id = v_beneficiary AND status = 'active'
     ORDER BY current_period_end DESC NULLS LAST
     LIMIT 1
     FOR UPDATE;

    IF v_sub_id IS NOT NULL THEN
      v_new_end := COALESCE(v_sub_end, now()) - make_interval(days => v_period_days);
      IF v_new_end <= now() THEN
        v_cancel_sub := true;
      ELSE
        v_shrink_end := v_new_end;
      END IF;
    END IF;
  END IF;

  IF v_is_full AND v_already_refunded = 0 THEN
    v_idempotency_key := 'payment_refund:' || v_merchant_oid || ':full';
  ELSE
    v_idempotency_key := 'payment_refund:' || v_merchant_oid || ':' || p_provider_ref;
  END IF;

  -- applying satırı (henüz applied değil — hata olursa transaction rollback)
  v_reason := jsonb_build_object(
    'state', 'applying',
    'ref', p_provider_ref,
    'source', COALESCE(NULLIF(p_source, ''), 'admin'),
    'kind', 'payment_refund',
    'merchant_oid', v_merchant_oid,
    'payment_id', p_payment_id,
    'actor_id', p_actor_id,
    'note', p_note,
    'to_reverse', v_to_reverse,
    'reversed', v_reversed,
    'unrecovered', v_unrecovered,
    'is_full', v_is_full,
    'cancel_subscription', v_cancel_sub,
    'shrink_period_end', v_shrink_end,
    'skip_subscription', NOT v_touch_subscription
  );

  IF p_pending_refund_id IS NOT NULL THEN
    UPDATE public.refunds
       SET amount_try = v_refund_kurus,
           reason = v_reason::text
     WHERE id = p_pending_refund_id
     RETURNING id INTO v_refund_id;
  END IF;

  IF v_refund_id IS NULL THEN
    -- Aynı ref applying ise onu kullan
    SELECT id INTO v_refund_id
      FROM public.refunds r
     WHERE r.payment_id = p_payment_id
       AND r.reason LIKE '{%'
       AND (r.reason::jsonb->>'ref') = p_provider_ref
       AND (r.reason::jsonb->>'state') IN ('pending', 'applying')
     ORDER BY created_at ASC
     LIMIT 1;

    IF v_refund_id IS NOT NULL THEN
      UPDATE public.refunds
         SET amount_try = v_refund_kurus, reason = v_reason::text
       WHERE id = v_refund_id;
    ELSE
      INSERT INTO public.refunds (payment_id, amount_try, reason)
      VALUES (p_payment_id, v_refund_kurus, v_reason::text)
      RETURNING id INTO v_refund_id;
    END IF;
  END IF;

  IF v_reversed > 0 THEN
    SELECT balance_after INTO v_existing_ledger
      FROM public.credit_ledger
     WHERE user_id = v_beneficiary AND idempotency_key = v_idempotency_key
     LIMIT 1;

    IF v_existing_ledger IS NULL THEN
      -- Hata yutulmaz: tüm transaction (refunds satırı dahil) geri alınır (B1).
      UPDATE public.credit_wallets
         SET period_credits = period_credits - CASE WHEN v_grant_type = 'period_grant' THEN v_reversed ELSE 0 END,
             bonus_topup_credits = bonus_topup_credits - CASE WHEN v_grant_type = 'period_grant' THEN 0 ELSE v_reversed END,
             updated_at = now()
       WHERE user_id = v_beneficiary;
      INSERT INTO public.credit_ledger (
        user_id, delta, balance_before, balance_after, entry_type, feature_key, idempotency_key, amount,
        deducted_from_period, deducted_from_bonus, metadata
      ) VALUES (
        v_beneficiary, -v_reversed, v_total_before, v_total_before - v_reversed, 'adjustment', 'payment_refund',
        v_idempotency_key, v_reversed,
        CASE WHEN v_grant_type = 'period_grant' THEN v_reversed ELSE 0 END,
        CASE WHEN v_grant_type = 'period_grant' THEN 0 ELSE v_reversed END,
        jsonb_build_object('reason', 'payment_refund:' || COALESCE(v_merchant_oid, ''), 'pool',
          CASE WHEN v_grant_type = 'period_grant' THEN 'period' ELSE 'bonus' END)
      );
    ELSE
      v_reversed := abs((
        SELECT delta FROM public.credit_ledger
         WHERE user_id = v_beneficiary AND idempotency_key = v_idempotency_key
         LIMIT 1
      ));
      v_unrecovered := GREATEST(v_to_reverse - v_reversed, 0);
    END IF;
  END IF;

  IF v_cancel_sub AND v_sub_id IS NOT NULL THEN
    UPDATE public.subscriptions
       SET status = 'cancelled', updated_at = now()
     WHERE id = v_sub_id AND status = 'active';

    UPDATE public.credit_wallets
       SET free_allowance_remaining = 0,
           period_ends_at = now() - interval '1 second',
           -- Merkezi Kredi: Paket Kredisi süresi doldurulur; kalan kısmı bir sonraki işlemde
           -- `credit_expire_period` deftere yazarak sıfırlar.
           period_expires_at = LEAST(COALESCE(period_expires_at, now()), now() - interval '1 second'),
           updated_at = now()
     WHERE user_id = v_beneficiary;
  ELSIF v_shrink_end IS NOT NULL AND v_sub_id IS NOT NULL THEN
    UPDATE public.subscriptions
       SET current_period_end = v_shrink_end, updated_at = now()
     WHERE id = v_sub_id AND status = 'active';
  END IF;

  IF v_is_full AND v_payment.status = 'paid' THEN
    UPDATE public.payments
       SET status = 'refunded', updated_at = now()
     WHERE id = p_payment_id AND status = 'paid';
  END IF;

  -- applied EN SONDA
  v_reason := v_reason || jsonb_build_object(
    'state', 'applied',
    'reversed', v_reversed,
    'unrecovered', v_unrecovered
  );
  UPDATE public.refunds
     SET reason = v_reason::text, amount_try = v_refund_kurus
   WHERE id = v_refund_id;

  INSERT INTO public.notifications (user_id, title, body)
  VALUES (
    v_beneficiary,
    CASE
      WHEN v_cancel_sub THEN 'Üyeliğin iade nedeniyle sonlandı'
      ELSE 'Ödemen iade edildi'
    END,
    CASE
      WHEN v_cancel_sub THEN
        'Ödemen iade edildi. ' || v_plan_name || ' üyeliğin iade nedeniyle sonlandı.'
      WHEN v_reversed > 0 THEN
        'Ödemen iade edildi. Hesabından ' || v_reversed || ' kredi geri alındı.'
      ELSE
        'Ödemen iade edildi.'
    END
  );

  RETURN jsonb_build_object(
    'ok', true,
    'refund_id', v_refund_id,
    'reversed', v_reversed,
    'unrecovered', v_unrecovered,
    'to_reverse', v_to_reverse,
    'is_full', v_is_full,
    'cancel_subscription', v_cancel_sub,
    'shrink_period_end', v_shrink_end,
    'message', 'İade işlendi.'
  );
END;
$BODY$;

REVOKE ALL ON FUNCTION public.apply_payment_refund(
  uuid, integer, text, text, uuid, text, uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_payment_refund(
  uuid, integer, text, text, uuid, text, uuid
) TO service_role;

-- 19) Mevcut kullanıcılar (idempotent; ikinci çalıştırma hiçbir kullanıcıya ikinci kez kredi yazmaz) -----------------
--  a) Etkin abonelik: planın Paket Kredisi (Sınav Haftası 350, Plus 600, Sigma 2.200), aboneliğin bitiş tarihiyle.
--     Kullanıcı başına tek satır (en yüksek paket); anahtar aboneliğe bağlı.
--  b) Etkin aboneliği olmayan, doğrulanmış (Google ya da onaylı e-posta) hesap: bir kez 25 Ek Kredi hediye
--     (grant_welcome_credits doğrulamayı kendisi sınar, welcome_credits_granted_at ile tek kez).
--  Eski süresiz bakiyeler (balance) taşınmaz: Burhan'ın kararı (3 Aralık 2026), yeni kod o sütunu okumaz.
SELECT public.grant_period_credits(
  s.user_id,
  COALESCE(s.monthly_allowance, 600),
  s.current_period_end,
  'migration:period:' || s.subscription_id::text,
  jsonb_build_object('reason', 'merkezi_kredi_gocu', 'plan', s.slug)
)
FROM (
  SELECT DISTINCT ON (sub.user_id)
    sub.user_id, sub.id AS subscription_id, sub.current_period_end, pl.slug, pl.monthly_allowance
  FROM public.subscriptions sub
  JOIN public.plans pl ON pl.id = sub.plan_id
  WHERE sub.status = 'active'
    AND COALESCE(pl.is_premium, false)
    AND sub.current_period_end IS NOT NULL
    AND sub.current_period_end > now()
  ORDER BY sub.user_id, COALESCE(pl.monthly_allowance, 0) DESC, sub.current_period_end DESC
) s;

SELECT public.grant_welcome_credits(p.id)
FROM public.profiles p
WHERE NOT EXISTS (
  SELECT 1
  FROM public.subscriptions sub
  JOIN public.plans pl ON pl.id = sub.plan_id
  WHERE sub.user_id = p.id
    AND sub.status = 'active'
    AND COALESCE(pl.is_premium, false)
    AND sub.current_period_end IS NOT NULL
    AND sub.current_period_end > now()
);

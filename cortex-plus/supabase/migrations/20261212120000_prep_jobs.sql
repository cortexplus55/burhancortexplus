-- Hazırlık Motoru Aşama 1 (12 Aralık 2026): kalıcı iş kuyruğu. YALNIZ EKLER: yeni tablo, yeni dizinler, yeni işlevler;
-- DROP, DELETE, var olan tabloya UPDATE yok. İki kez çalıştırmak zararsız.
--
-- Ürün sahibi "uygula" deyince uygulanır; aynı oturumda kayıt satırı:
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261212120000', 'prep_jobs') on conflict (version) do nothing;
--
-- YAYIN SIRASI: kod göçsüz de çalışır. Bayrak (`prep_engine_jobs`) kapalıyken kuyruk hiç kullanılmaz; açıkken tablo
-- yoksa kuyruğa yazma düşer ve kurulum bugünkü `after()` yoluna döner. Dakikalık işçi tablo yoksa hiçbir şey yapmaz.
--
-- Erişim: satır güvenliği açık, politika yok; tarayıcı rolleri tabloyu okuyamaz, yazamaz ve işlevleri çağıramaz.
-- Yalnız sunucu anahtarı (service_role).

CREATE TABLE IF NOT EXISTS public.prep_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prep_id uuid NOT NULL REFERENCES public.exam_preps (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (char_length(kind) BETWEEN 1 AND 40),
  -- Aynı hazırlık ve adım için tek iş: "<hazırlık>:<tür>[:<adım>]". Tam (kısmi olmayan) tekil dizin: istemci
  -- `upsert(…, { onConflict: "dedupe_key", ignoreDuplicates: true })` ile yazar.
  dedupe_key text NOT NULL CHECK (char_length(dedupe_key) BETWEEN 1 AND 200),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'dead')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  run_after timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS prep_jobs_dedupe_key_idx ON public.prep_jobs (dedupe_key);
CREATE INDEX IF NOT EXISTS prep_jobs_queue_idx ON public.prep_jobs (run_after) WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS prep_jobs_lease_idx ON public.prep_jobs (lease_until) WHERE status = 'running';
CREATE INDEX IF NOT EXISTS prep_jobs_prep_idx ON public.prep_jobs (prep_id);
CREATE INDEX IF NOT EXISTS prep_jobs_user_idx ON public.prep_jobs (user_id);

ALTER TABLE public.prep_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.prep_jobs FROM PUBLIC;
REVOKE ALL ON public.prep_jobs FROM anon, authenticated;
GRANT ALL ON public.prep_jobs TO service_role;

-- Yeniden deneme aralığı: 1. başarısızlıktan sonra 30 sn, 2.'den sonra 2 dk, 3.'ten sonra 10 dk; 4. başarısızlık "dead".
CREATE OR REPLACE FUNCTION public.prep_job_backoff(p_attempts integer)
RETURNS interval
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_attempts <= 1 THEN interval '30 seconds'
    WHEN p_attempts = 2 THEN interval '2 minutes'
    ELSE interval '10 minutes'
  END;
$$;

-- Sırası gelen işleri sahiplenir: deneme sayısı bir artar, kira 5 dakika. Aynı işi iki işçi alamaz (SKIP LOCKED).
CREATE OR REPLACE FUNCTION public.claim_prep_jobs(p_batch integer)
RETURNS SETOF public.prep_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  WITH picked AS (
    SELECT j.id
    FROM public.prep_jobs j
    WHERE j.status = 'queued' AND j.run_after <= now()
    ORDER BY j.run_after, j.created_at
    LIMIT greatest(1, least(coalesce(p_batch, 1), 50))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.prep_jobs j
  SET status = 'running',
      attempts = j.attempts + 1,
      lease_until = now() + interval '5 minutes',
      updated_at = now()
  FROM picked
  WHERE j.id = picked.id
  RETURNING j.*;
END;
$$;

-- İşi bitirir. Başarılıysa "done"; değilse 4. denemede "dead", öncesinde yeniden kuyruğa (bekleme `prep_job_backoff`).
-- Yalnız "running" iş bitirilir (kirası geri alınmış işin geç gelen sonucu yok sayılır); dönen değer yeni durum.
CREATE OR REPLACE FUNCTION public.finish_prep_job(p_id uuid, p_ok boolean, p_error text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status text;
BEGIN
  UPDATE public.prep_jobs j
  SET status = CASE WHEN p_ok THEN 'done' WHEN j.attempts >= 4 THEN 'dead' ELSE 'queued' END,
      run_after = CASE WHEN p_ok OR j.attempts >= 4 THEN j.run_after ELSE now() + public.prep_job_backoff(j.attempts) END,
      lease_until = NULL,
      last_error = CASE WHEN p_ok THEN j.last_error ELSE left(coalesce(p_error, 'failed'), 500) END,
      updated_at = now()
  WHERE j.id = p_id AND j.status = 'running'
  RETURNING j.status INTO v_status;
  RETURN v_status;
END;
$$;

-- Süresi dolan kiraları geri alır (işçi çöktü ya da zaman aşımına uğradı): başarısız deneme sayılır.
CREATE OR REPLACE FUNCTION public.release_expired_prep_jobs()
RETURNS TABLE (job_id uuid, job_prep_id uuid, job_kind text, new_status text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.prep_jobs j
  SET status = CASE WHEN j.attempts >= 4 THEN 'dead' ELSE 'queued' END,
      run_after = CASE WHEN j.attempts >= 4 THEN j.run_after ELSE now() + public.prep_job_backoff(j.attempts) END,
      lease_until = NULL,
      last_error = 'lease_expired',
      updated_at = now()
  WHERE j.status = 'running' AND j.lease_until < now()
  RETURNING j.id, j.prep_id, j.kind, j.status;
END;
$$;

REVOKE ALL ON FUNCTION public.prep_job_backoff(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_prep_jobs(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_prep_job(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_expired_prep_jobs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prep_job_backoff(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_prep_jobs(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_prep_job(uuid, boolean, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_expired_prep_jobs() TO service_role;

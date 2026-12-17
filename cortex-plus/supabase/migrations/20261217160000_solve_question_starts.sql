-- G9 (17 Aralık 2026): toplu soru çözümünde "çözümü başladı" işareti veritabanında.
--
-- Önce işaret Redis'te (yoksa süreç belleğinde) duruyordu; Redis yapılandırılmamış ya da kesik canlıda başka bir sunucu
-- örneği işareti görmüyor, "Durdur"da çözümü başlamış sorunun kredisi de iade edilebiliyordu (ücretsiz çözüm). İşaret
-- artık burada; kod tablo yokken eski yoldan çalışır (src/lib/solve/solve-batch.ts).
--
-- Yalnız ekler; tarayıcıya hiç izin yok (yazma ve okuma sunucu anahtarıyla). Canlıya yalnız Burhan "uygula" deyince.

CREATE TABLE IF NOT EXISTS public.solve_question_starts (
  charge_key text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS solve_question_starts_user_idx ON public.solve_question_starts (user_id);
CREATE INDEX IF NOT EXISTS solve_question_starts_started_idx ON public.solve_question_starts (started_at);

ALTER TABLE public.solve_question_starts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.solve_question_starts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.solve_question_starts TO service_role;

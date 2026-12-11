-- Öğrenci yorumları (11 Aralık 2026, L-4). YALNIZ EKLER: CREATE ... IF NOT EXISTS ve CREATE OR REPLACE FUNCTION; DROP,
-- DELETE, UPDATE yok. İki kez çalıştırmak zararsız.
--
-- Ürün sahibi SQL ekranında uygular ve aynı oturumda kayıt satırını yazar:
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261211150000', 'ogrenci_yorumlari') on conflict (version) do nothing;
--
-- YAYIN SIRASI: kod göçsüz de çalışır (kart açılmaz, onay kuyruğu "tablo yok" der, ana sayfada bölüm çizilmez, Başarı
-- Karnesi bugünkü gibi kaydedilir). Göç kod yayınından önce ya da sonra uygulanabilir.
--
-- Erişim: satır güvenliği açık, politika yok; tarayıcı rolleri tabloyu okuyamaz ve yazamaz. Yazma ve okuma yalnız sunucu
-- anahtarıyla. Herkese açık tek okuma `public_testimonials`: yalnız ONAYLI, İZNİ SÜREN ve gövdesi olan yorumlar, ancak
-- böyle en az 3 yorum varken; 18 yaşından küçüğün adı hiçbir zaman dönmez (yazımda da saklanmaz: CHECK).

CREATE TABLE IF NOT EXISTS public.student_testimonials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  -- "bir_cumle": Sınavlar'daki "Bir cümleyle anlat" kartı (öğrenci başına bir kez); "basari_karnesi": sınav sonrası kart.
  source text NOT NULL CHECK (source IN ('bir_cumle', 'basari_karnesi')),
  exam_feedback_id uuid UNIQUE REFERENCES public.exam_feedback_testimonials (id) ON DELETE CASCADE,
  body text,
  display_name text,
  -- Yazım anındaki yaş beyanı; beyan yoksa küçük sayılır (en koruyucu).
  minor boolean NOT NULL DEFAULT true,
  grade_label text,
  exam_label text,
  -- Herkese açık gösterim izni: varsayılan kapalı; metni ve sürümü saklanır. Ayarlar'dan geri çekilir.
  consent_public boolean NOT NULL DEFAULT false,
  consent_text text,
  consent_version text,
  consent_at timestamptz,
  -- pending: onay bekliyor · approved: gösterilebilir · hidden: yönetim gizledi · dismissed: kart "Şimdi değil" dendi.
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'hidden', 'dismissed')),
  -- Kartın görüldüğü ISO hafta: aynı hafta haftalık anket çıkmaz.
  prompt_week text,
  reviewed_at timestamptz,
  reviewed_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT student_testimonials_body_check
    CHECK (status = 'dismissed' OR (body IS NOT NULL AND char_length(body) BETWEEN 1 AND 1000)),
  CONSTRAINT student_testimonials_minor_name_check
    CHECK (NOT minor OR display_name IS NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS student_testimonials_one_prompt
  ON public.student_testimonials (user_id)
  WHERE source = 'bir_cumle';

CREATE INDEX IF NOT EXISTS student_testimonials_user_idx
  ON public.student_testimonials (user_id);

CREATE INDEX IF NOT EXISTS student_testimonials_public_idx
  ON public.student_testimonials (status, consent_public, reviewed_at DESC);

ALTER TABLE public.student_testimonials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_testimonials FROM PUBLIC;
REVOKE ALL ON public.student_testimonials FROM anon, authenticated;
GRANT ALL ON public.student_testimonials TO service_role;

-- Herkese açık okuma: yalnız onaylı + izinli + gövdeli; en az 3 yoksa hiçbir şey. Küçüğün adı dönmez.
CREATE OR REPLACE FUNCTION public.public_testimonials(p_limit integer DEFAULT 6)
RETURNS TABLE (body text, display_name text, grade_label text, exam_label text, minor boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH shown AS (
    SELECT
      t.body,
      CASE WHEN t.minor THEN NULL ELSE t.display_name END AS display_name,
      t.grade_label,
      t.exam_label,
      t.minor,
      t.reviewed_at,
      t.created_at
    FROM public.student_testimonials t
    WHERE t.status = 'approved'
      AND t.consent_public
      AND t.body IS NOT NULL
  )
  SELECT s.body, s.display_name, s.grade_label, s.exam_label, s.minor
  FROM shown s
  WHERE (SELECT count(*) FROM shown) >= 3
  ORDER BY s.reviewed_at DESC NULLS LAST, s.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 6), 3), 12);
$$;

REVOKE ALL ON FUNCTION public.public_testimonials(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_testimonials(integer) TO anon, authenticated, service_role;

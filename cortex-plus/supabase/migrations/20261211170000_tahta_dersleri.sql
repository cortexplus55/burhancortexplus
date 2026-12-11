-- "Tahtada anlat" dersleri ve tahta notları (11 Aralık 2026). YALNIZ EKLER: CREATE ... IF NOT EXISTS; DROP, DELETE,
-- UPDATE yok. İki kez çalıştırmak zararsız.
--
-- Ürün sahibi SQL ekranında uygular ve aynı oturumda kayıt satırını yazar:
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261211170000', 'tahta_dersleri') on conflict (version) do nothing;
--
-- YAYIN SIRASI: kod göçsüz de çalışır. Tablo yokken tahta yine açılır ve oynar (kimlik geçicidir); yalnız "Tahta notu"
-- kaydı ve Sınav Sabahı Kağıdı'na ekleme 503 "şu an kaydedilemedi" der. Göç kod yayınından önce ya da sonra uygulanabilir.
--
-- Erişim: satır güvenliği açık, politika yok; tarayıcı rolleri tabloyu okuyamaz ve yazamaz. Yazma ve okuma yalnız sunucu
-- anahtarıyla ve her sorgu öğrencinin kendi kimliğiyle süzülür. Kredi bu tabloda değil: tahta dersi kendi eylem
-- koduyla (`BOARD_LESSON_GENERATE`, 5 Kredi; ayna satırı göç 20261211180000) düşer. Hesap silinince satırlar gider (`account-deletion.ts`; CASCADE da var).

CREATE TABLE IF NOT EXISTS public.board_lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  -- Hazırlıktan açıldıysa; hazırlık silinince tahta notu da gider.
  exam_prep_id uuid REFERENCES public.exam_preps (id) ON DELETE CASCADE,
  question text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 400),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  -- board: çizimli tahta (yerleşimden geçmiş model) · notebook: düz anlatım yedeği (Canlı Defter).
  mode text NOT NULL CHECK (mode IN ('board', 'notebook')),
  model jsonb NOT NULL,
  -- Tahta notu: tahtanın son hâli (model) + kısa maddeler; bitince hazırlığa kaydedilir.
  note_saved_at timestamptz,
  note_lines jsonb,
  -- Öğrenci "Sınav Sabahı Kağıdı'na ekle" dediyse kâğıt bu notu okur.
  in_cram boolean NOT NULL DEFAULT false,
  teacher_character text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS board_lessons_user_idx ON public.board_lessons (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS board_lessons_prep_note_idx ON public.board_lessons (exam_prep_id, note_saved_at)
  WHERE note_saved_at IS NOT NULL;

ALTER TABLE public.board_lessons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.board_lessons FROM PUBLIC;
REVOKE ALL ON public.board_lessons FROM anon, authenticated;
GRANT ALL ON public.board_lessons TO service_role;

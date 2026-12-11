-- Tahtada anlat (11 Aralık 2026). YALNIZ EKLER: yönetim görünümü için kredi tarifesinin aynasına tek satır. Tutarın
-- kaynağı `src/lib/credits/config.ts` (`board_lesson: 5`, eylem kodu `BOARD_LESSON_GENERATE`); kod bu tabloyu okumaz.
--
-- Ürün sahibi SQL ekranında uygular ve aynı oturumda kayıt satırını yazar:
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261211180000', 'tahta_kredi') on conflict (version) do nothing;
--
-- YAYIN SIRASI: koddan önce ya da sonra. Kod onsuz çalışır (kesinti tutarı koddan); yalnız `/admin/sistem`
-- "Kredi kuralı aynası" satırı bu kod için ayna satırı görmez (kritik değil).

INSERT INTO public.credit_rules (action_code, credit_cost, model_tier, description, active)
VALUES ('BOARD_LESSON_GENERATE', 5, 'standard', 'Tahtada anlat: öğretmen tahtada çizerek, sesli anlatır (5; sesi dahil, çıkmazsa iade)', true)
ON CONFLICT (action_code) DO NOTHING;

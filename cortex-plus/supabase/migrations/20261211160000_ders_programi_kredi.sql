-- Ders programı fotoğrafını okuma (11 Aralık 2026, L-5). YALNIZ EKLER: yönetim görünümü için kredi tarifesinin aynasına
-- tek satır. Tutarın kaynağı `src/lib/credits/config.ts` (`schedule_photo: 2`); kod bu tabloyu okumaz.
--
-- Ürün sahibi SQL ekranında uygular ve aynı oturumda kayıt satırını yazar:
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261211160000', 'ders_programi_kredi') on conflict (version) do nothing;
--
-- YAYIN SIRASI: koddan önce ya da sonra. Kod onsuz çalışır (kesinti tutarı koddan); yalnız `/admin/sistem`
-- "Kredi kuralı aynası" satırı bu kod için ayna satırı görmez (kritik değil). Ders programının kendisi göçsüzdür.

INSERT INTO public.credit_rules (action_code, credit_cost, model_tier, description, active)
VALUES ('SCHEDULE_PHOTO_READ', 2, 'standard', 'Ders programı fotoğrafını okuma (L-5: 2, okunamazsa iade)', true)
ON CONFLICT (action_code) DO NOTHING;

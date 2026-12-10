-- Model geçişi fiyat satırları (10 Aralık 2026, L-0). Yalnız EKLER; var olan hiçbir satıra, tabloya ya da işleve
-- dokunmaz; iki kez çalışınca aynı sonuç (ON CONFLICT DO NOTHING). Kayıt satırı:
--   insert into supabase_migrations.schema_migrations (version, name) values ('20261210125000', 'model_gecisi_fiyatlari')
--     on conflict (version) do nothing;
--
-- Sıra: kod yayınından ÖNCE ya da SONRA fark etmez. Göçten önce de kod çalışır; eksik olan yalnız gider görünümüdür:
-- fiyat satırı yokken /admin/maliyetler ve Kurucu Kokpiti bu modellerin satırlarını saymaz.
--
-- Fiyatlar developers.openai.com model ve fiyat sayfalarından (10 Aralık 2026'da okundu):
--   gpt-transcribe          dakikada 0,0045 $. Birim kilobayt (dakikada ~180 KB; `src/lib/tutor/realtime/usage.ts`):
--                           0,0045 / 180 × 1000 = 0,025.
--   gpt-6.1-terra           1M jetonda girdi 1 $, çıktı 5 $ → 1k başına 0,001 / 0,005.
--   gpt-image-2.6-flare     resim çıktısı 1M jetonda 30 $; 1024x1536 düşük kalite ölçülen 664 jeton ≈ 0,02 $ / resim.
--   gpt-image-2.6-sunburst  aynı fiyat. Birim resim (tokensIn = 1): 1k resim başına 20.
-- Seslendirme (gpt-realtime-2.1-mini) için yeni satır gerekmez: metin ve ses satırları 20261121170000'de var
-- (`gpt-realtime-2.1-mini`, `gpt-realtime-2.1-mini-audio`); kullanım kaydı bu iki modele ayrı satır yazar.

INSERT INTO public.ai_model_prices (model, input_per_1k, output_per_1k)
VALUES
  ('gpt-transcribe', 0.025000, 0.000000),
  ('gpt-6.1-terra', 0.001000, 0.005000),
  ('gpt-image-2.6-flare', 20.0, 0),
  ('gpt-image-2.6-sunburst', 20.0, 0)
ON CONFLICT (model) DO NOTHING;

-- Doğrulama:
--   select model, input_per_1k, output_per_1k from public.ai_model_prices
--    where model in ('gpt-transcribe', 'gpt-6.1-terra', 'gpt-image-2.6-flare', 'gpt-image-2.6-sunburst') order by 1;

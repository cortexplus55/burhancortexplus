-- 8.10 · 29 Aralık 2026 · Yalnız sağlayıcı maliyeti tahmini, öğrenci tarifesi değildir.
-- https://developers.openai.com/api/docs/models/gpt-realtime-2.1
-- 1M metin girdi/çıktı 4/24 USD, ses 32/64 USD. Tablonun birimi 1.000 jeton.
-- speech.ts / realtimeUsageRows, yedekte de metin ve sesi ayrı satırlara yazar.
-- Mini için 20261121170000 var. Önceki fiyat veya kullanım kaydına dokunma.
INSERT INTO public.ai_model_prices (model, input_per_1k, output_per_1k)
VALUES
  ('gpt-realtime-2.1', 0.004000, 0.024000),
  ('gpt-realtime-2.1-audio', 0.032000, 0.064000)
ON CONFLICT (model) DO NOTHING;

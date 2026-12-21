-- Canlı yazıya dökümün iç gider tahmini. Öğrenci kredileri, paketler ve eski hareketler değişmez.
-- https://developers.openai.com/api/docs/models/gpt-live-transcribe (21 Aralık 2026), 0,017 USD/dakika.
-- voice-turn.ts ve live-voice-server.ts saniyede 3 birim yazar. Bir dakika 180 birim eder.
-- Bin birim başına 0,017 * 1000 / 180 = 0,094444 USD. Fiyat, modelin mevcut satırını ezmez.
INSERT INTO public.ai_model_prices (model, input_per_1k, output_per_1k)
VALUES ('gpt-live-transcribe', 0.094444, 0.000000)
ON CONFLICT (model) DO NOTHING;

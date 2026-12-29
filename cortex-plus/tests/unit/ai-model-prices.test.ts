import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { priceForModel, usageCostUsd } from "@/lib/billing/model-price";
import { LIVE_STT } from "@/lib/tutor/realtime/live-transcription";
import { env } from "@/lib/env";
import { EMBEDDING_MODEL } from "@/lib/rag/pipeline";

/*
  Bekçi: kodun çağırabildiği her modelin bir fiyat satırı olmalı.

  `/admin/maliyetler` gideri `ai_usage_events × ai_model_prices` çarpımından
  buluyor ve fiyat satırı bulamadığı işlemi **sessizce atlıyor** — hata da
  vermiyor, sayfa sadece eksik bir toplam gösteriyor. Tablo aylarca hiç
  tohumlanmadığı için o toplam her zaman sıfırdı ve kimse fark etmedi.

  Yeni bir model devreye alınıp fiyatı girilmezse aynı sessizlik geri gelir.
  Bu test o yüzden var: migration'ı okuyup kodun kullandığı adlarla
  karşılaştırıyor. Uygulanmış tohum dosyası olduğu gibi durur; sonraki
  model kendi dosyasına yazılır.
*/
const MIGRATIONS = [
  "20260914120000_seed_ai_model_prices.sql",
  "20260925120000_seed_gpt41_mini_price.sql",
  "20260929200000_gpt41_price_yearly_allowance.sql",
  "20261002100000_gpt6_luna_price.sql",
  "20261121170000_realtime_voice_minute.sql",
  "20261121230000_gpt4o_transcribe_price.sql",
  "20261210125000_model_gecisi_fiyatlari.sql",
  "20261221150000_canli_yazi_maliyeti.sql",
  "20261229103500_realtime_fallback_prices.sql",
].map((file) => path.resolve(__dirname, "../../supabase/migrations", file));

function pricedModels(): Map<string, { input: number; output: number }> {
  const sql = MIGRATIONS.map((file) => readFileSync(file, "utf8")).join("\n");
  const rows = new Map<string, { input: number; output: number }>();
  for (const m of sql.matchAll(
    /\('([^']+)',\s*([0-9.]+),\s*([0-9.]+)(?:,\s*now\(\))?\)/g,
  )) {
    rows.set(m[1], { input: Number(m[2]), output: Number(m[3]) });
  }
  return rows;
}

describe("ai_model_prices tohumu", () => {
  const priced = pricedModels();

  it("bütün satırları okuyabiliyor (luna, Realtime, model geçişi dahil)", () => {
    // 8 ilk tohum + 6 Realtime + gpt-4o-transcribe + 4 model geçişi + canlı yazıya döküm + 2 yedek.
    expect(priced.size).toBe(22);
  });

  it("bir dakikalık canlı yazıya döküm 180 süre birimiyle ayrı fiyatlanır", () => {
    const live = priceForModel(LIVE_STT, priced);
    expect(usageCostUsd(live, 180, 0)).toBe(0.017);
    expect(usageCostUsd(live, 90, 0)).toBe(0.0085);
    expect(usageCostUsd(priced.get("gpt-transcribe")!, 180, 0)).toBe(0.0045);
  });

  it.each([
    ["standart metin", env.OPENAI_STANDARD_MODEL],
    ["ders taslağı", env.OPENAI_LESSON_MODEL],
    ["ücretsiz ders taslağı", env.OPENAI_LESSON_FREE_MODEL],
    ["gelişmiş metin", env.OPENAI_ADVANCED_MODEL],
    ["outline standart", env.OPENAI_OUTLINE_STANDARD_MODEL],
    ["outline büyük belge", env.OPENAI_OUTLINE_LARGE_MODEL],
    // Seslendirme Realtime modeli (10 Aralık 2026): metin ve ses satırı ayrı yazılır (`speech.ts` realtimeUsageRows).
    ["seslendirme (metin)", env.OPENAI_TTS_MODEL],
    ["seslendirme (ses)", `${env.OPENAI_TTS_MODEL}-audio`],
    ["yedek metin", env.OPENAI_TTS_FALLBACK_MODEL],
    ["yedek ses", `${env.OPENAI_TTS_FALLBACK_MODEL}-audio`],
    ["çözümleme", env.OPENAI_STT_MODEL],
    ["gömme", EMBEDDING_MODEL],
  ])("%s modelinin fiyatı var: %s", (_label, model) => {
    expect(priced.has(model)).toBe(true);
  });

  it.each([
    ["gpt-realtime-2.1", 4, 24],
    ["gpt-realtime-2.1-audio", 32, 64],
    ["gpt-realtime-2.1-mini", 0.6, 2.4],
    ["gpt-realtime-2.1-mini-audio", 10, 20],
  ] as const)("bir milyon birim için bağımsız girdi ve çıktı · %s", (model, input, output) => {
    const rate = priceForModel(model, priced);
    expect(usageCostUsd(rate, 1_000_000, 0)).toBe(input);
    expect(usageCostUsd(rate, 0, 1_000_000)).toBe(output);
  });

  it("her fiyat pozitif — sıfır fiyat sessizce bedava sayardı", () => {
    for (const [model, row] of priced) {
      expect(row.input, `${model} girdi fiyatı`).toBeGreaterThan(0);
    }
  });

  it("gelişmiş model standarttan pahalı", () => {
    const std = priced.get(env.OPENAI_STANDARD_MODEL)!;
    const adv = priced.get(env.OPENAI_ADVANCED_MODEL)!;
    expect(adv.input).toBeGreaterThan(std.input);
    expect(adv.output).toBeGreaterThan(std.output);
  });

  it("birim uyarısı belgede duruyor", () => {
    // Kolon adı jeton diyor, ses satırları karakter/kilobayt tutuyor.
    // Bu uyarı kaybolursa sonraki okuyan yanlış birimle satır ekler.
    const sql = MIGRATIONS.map((file) => readFileSync(file, "utf8")).join("\n");
    expect(sql).toMatch(/KARAKTER/);
    expect(sql).toMatch(/KILOBAYT/);
    expect(sql).toMatch(/TAHMIN/);
  });

  it("ders modeli ayarları asıl modele düşer (2 Ekim 2026'dan beri her plan aynı modelde)", () => {
    // Eski kademe ayrımı (abone gpt-4.1, ücretsiz gpt-4.1-mini) kalktı; 10 Aralık 2026'da ikisi de kapanan model
    // olduğu için varsayılanları asıl modele (luna) çekildi. Emekli ad ortamda yazılı kalsa da `env.ts` çevirir.
    expect(env.OPENAI_LESSON_MODEL).toBe(env.OPENAI_CONTENT_MODEL);
    expect(env.OPENAI_LESSON_FREE_MODEL).toBe(env.OPENAI_CONTENT_MODEL);
  });
});

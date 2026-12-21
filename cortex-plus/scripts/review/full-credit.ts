/**
 * Çevrimdışı senaryo. node --import tsx scripts/review/full-credit.ts < maliyetler.json
 * Girdi bir JSON dizisidir. Örnek tests/unit/full-credit.test.ts içinde.
 *
 * Bir satır aynı dönem, kanal ve üründe bir satışa düşen tutarlardır.
 * netSalesKurus iade ve KDV çıktıktan sonra, platform payı kesilmeden önceki satıştır.
 * Yalnız platform kesintisini (platformKurus) veya bu kesintiden sonraki tutarı
 * (payoutKurus) ver. freeKurus hediye/deneme ve ücretsiz kullanımların payıdır.
 * fixedAndOtherKurus altyapı, reklam, emek, destek ve vergi karşılığı dahil kalan paydır.
 * Her gideri tek kaleme yaz. unitMicros işlem başına değişken maliyettir
 * (1 TL = 1.000.000 mikro TL, sesli görüşmede dakika başına). Faturalanan başarısız
 * denemeleri de içerir. Boş veriler bilinmiyor olarak kalır, doğrulanmış sıfır ayrıdır.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { creditCostsFor, PLAN_CREDIT_GRANTS, TOPUP_PACKS, type FeatureKey } from "../../src/lib/credits/config";

const products = [...PLAN_CREDIT_GRANTS, ...TOPUP_PACKS];
const channels = ["web", "google-play", "app-store"] as const;
const tariffs = ["v1", "v2"] as const;
// Sabit kredi maliyetli işler. Her satır ayrı bir kullanım senaryosu, sonuçlar toplanmaz.
const features = ["chat_message", "live_voice_minute", "flashcards", "true_false", "question_solve",
  "quiz", "lesson", "board_lesson", "podcast", "video_lesson"] as const satisfies readonly FeatureKey[];
const microsPerKurus = 10_000;
// Kuruş dönüşümü, paket başına çarpım ve toplamlar güvenli tam sayı aralığında kalsın.
const amount = z.int().min(0).max(100_000_000_000).nullish();
const sample = z.strictObject({
  channel: z.enum(channels), tariff: z.enum(tariffs),
  slug: z.string().refine(value => products.some(p => p.slug === value)),
  netSalesKurus: amount, platformKurus: amount, payoutKurus: amount, freeKurus: amount, fixedAndOtherKurus: amount,
  unitMicros: z.partialRecord(z.enum(features), amount).nullish(),
}).refine(s => s.platformKurus == null || s.payoutKurus == null)
  .refine(s => s.payoutKurus == null || s.netSalesKurus == null || s.payoutKurus <= s.netSalesKurus);

function budget(s?: z.infer<typeof sample>) {
  if (!s?.netSalesKurus || s.freeKurus == null || s.fixedAndOtherKurus == null) return null;
  const payout = s.payoutKurus ?? (s.platformKurus == null ? null : s.netSalesKurus - s.platformKurus);
  if (payout == null) return null;
  const beforeUsage = (payout - s.freeKurus - s.fixedAndOtherKurus) * microsPerKurus;
  const target = s.netSalesKurus * microsPerKurus / 4;
  return { beforeUsage, target };
}

export function fullCreditReport(input: unknown = []) {
  const rows = z.array(sample).parse(input);
  return products.flatMap(({ slug, priceTry, credits }) => channels.flatMap(channel => tariffs.map(tariff => {
    const matches = rows.filter(r => r.slug === slug && r.channel === channel && r.tariff === tariff);
    if (matches.length > 1) throw Error("duplicate_scenario");
    const amounts = budget(matches[0]);
    const budgetMicros = amounts ? amounts.beforeUsage - amounts.target : null;
    const rates = creditCostsFor(tariff);
    if (rates.chat_message !== 1) throw Error("review_remainder_cost");
    const costs = matches[0]?.unitMicros;
    const uses = features.map(feature => {
      const count = Math.floor(credits / rates[feature]);
      const extraChats = credits % rates[feature];
      const unit = costs?.[feature];
      const chat = extraChats === 0 ? 0 : costs?.chat_message;
      const profitMicros = amounts && unit != null && chat != null
        ? amounts.beforeUsage - count * unit - extraChats * chat : null;
      return { feature, count, extraChats, profitMicros,
        meets25: amounts && profitMicros != null ? profitMicros >= amounts.target : null };
    });
    return { slug, channel, tariff, credits, listTry: priceTry, budgetMicros,
      maxMicrosPerCredit: budgetMicros == null || budgetMicros < 0 ? null : Math.floor(budgetMicros / credits),
      uses };
  })));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const raw = process.stdin.isTTY ? "" : readFileSync(0, "utf8").trim();
    console.log(JSON.stringify(fullCreditReport(raw ? JSON.parse(raw) : []), null, 2));
  } catch {
    console.error("Girdiyi kontrol et. Kanal, ürün ve tarife başına tek satır gerekli. Tutarlar negatif olamaz.");
    process.exitCode = 1;
  }
}

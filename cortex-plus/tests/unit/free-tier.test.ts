import { readFileSync } from "fs";
import { readSource } from "./helpers/node-sources";
import { describe, expect, it } from "vitest";
import { quotaView } from "@/lib/credits/period";
import {
  DOCUMENT_CREDIT_SENTENCE,
  FREE_DOCUMENT_SENTENCE,
  FREE_PAGE_TOTAL,
  FREE_PREP_LIMIT,
  FREE_PREP_LIMIT_CODE,
  freePageCapLine,
} from "@/lib/billing/free-tier-copy";
import { tierComparisonRows } from "@/lib/billing/tier-presentation";

/**
 * Ücretsiz katman (3 Ekim 2026, ürün sahibinin kararı; kıyas ürününün ücretsiz
 * hesabı aynı gün ölçüldü: tek sohbet mesajı günlük hakkın %64'ü, yeni
 * hazırlık kurmak kapalı):
 *   - günde 1 derslik hak (2 kredi); her şey aynı haktan
 *   - bir sınav hazırlığı
 *   - hesap başına toplam 5 sayfa belge işleme
 *   - resim sayfası hakkı dolunca belge reddedilmez, o sayfalar atlanır
 *   - konu haritası, kurulum sohbeti ve (ücretsizde) belge işleme öğrenme
 *     hakkından yemez — belgenin sınırı 5 sayfa
 */
const read = (path: string) => readSource(path);

describe("ücretsiz katman sınırları", () => {
  // Kredi v3 (24 Ekim 2026): ücretsiz hesabın günlük kredisi 0; ders, mesaj, fotoğraf sayaçla (free-meters.ts).
  // Günlük hakkın 0'ı kodla birlikte yayına giren ayrı göçte; sayaçlar koddan önce gelen 20261024121000'de.
  it("günlük kredi 0: SQL ve arayüz aynı sayıyı söylüyor", () => {
    const zero = read("supabase/migrations/20261024123000_free_daily_zero.sql");
    expect(zero).toContain("v_allowance := 0;");
    expect(zero).toContain("ALTER TABLE public.credit_wallets ALTER COLUMN free_allowance_remaining SET DEFAULT 0;");
    expect(read("supabase/migrations/20261024121000_free_tier_counts.sql")).not.toContain("v_allowance := 0;");
    expect(quotaView(null, false).allowance).toBe(0);
  });

  // 31 Ekim 2026 (Paket J1 #3, ilk doz bedava): 5 → 25 sayfa.
  it("bir hazırlık ve toplam 25 sayfa kapıda; fiyat tablosu kilit değil kredi anlatır (Merkezi Kredi)", () => {
    // Kapının sayıları (kilit mantığı, ayrı iş) yerinde.
    expect(FREE_PREP_LIMIT).toBe(1);
    expect(FREE_PAGE_TOTAL).toBe(25);
    const rows = tierComparisonRows();
    // Merkezi Kredi (3 Aralık 2026): fiyat tablosunda hazırlık ve sayfa sınırı satırı yok; belge kademeli kredi.
    expect(rows.find((row) => row.label === "Sınav hazırlığı")).toBeUndefined();
    expect(rows.find((row) => row.label === "Belge işleme")).toBeUndefined();
    for (const row of rows) expect(`${row.free} ${row.plus} ${row.sigma}`, row.label).not.toMatch(/Plus'ta|Toplam \d+ sayfa/);
    expect(FREE_DOCUMENT_SENTENCE).toBe(DOCUMENT_CREDIT_SENTENCE);
    expect(FREE_DOCUMENT_SENTENCE).not.toMatch(/Plus'ta|toplam \d+ sayfa/);
    expect(freePageCapLine(211, 25)).toContain("211 sayfalık belgenin ilk 25 sayfası");
  });

  // Merkezi Kredi (3 Aralık 2026): hazırlık sayısı sınırı kalktı (free-prep-limit.ts silindi); belgesiz yol 2 Kredi.
  it("belge kademesi: seçilen aralığın sayfası; işlenen sayfa sayısı yazılır", () => {
    const pdf = read("src/lib/documents/pdf-ingestion.ts");
    expect(pdf).not.toContain("freePagesRemaining");
    expect(pdf).toMatch(/page_count: Math\.max\(0, total - range\.start \+ 1\)/);
    expect(pdf).toMatch(/source_page_count: read\.total/);
    expect(read("src/lib/rag/pipeline.ts")).not.toContain("free_page_limit");
  });

  it("resim sayfası hakkı dolunca belge düşmüyor; yalnız hiçbir sayfa okunamazsa", () => {
    const pdf = read("src/lib/documents/pdf-ingestion.ts");
    expect(pdf).not.toMatch(/if \(data !== true\) throw new Error\("photo_quota_exhausted"\)/);
    expect(pdf).toMatch(/quotaSkipped: true/);
    expect(pdf).toMatch(/read\.scanSkipped\.length \? "photo_quota_exhausted" : "empty_content"/);
  });

  it("konu haritası ve kurulum sohbeti krediden düşmüyor", () => {
    expect(read("src/lib/documents/outline-oneshot.ts")).toMatch(/chargeCredits: false,\s*usageCode: "TOPIC_MAP_OUTLINE"/);
    expect(read("src/app/api/learning/exam-prep/intake/route.ts")).toMatch(/chargeCredits: false,\s*usageCode: "PREP_INTAKE"/);
    const generate = read("src/lib/ai/generate.ts");
    expect(generate).toMatch(/const charge = params\.chargeCredits !== false;/);
    expect(generate.match(/if \(charge\) await refundCredits/g)?.length).toBe(2);
    expect(generate).toMatch(/if \(charge\) await commitCredits/);
  });

  // Kredi sistemi v2: ücretlide sayfa başına kredi (metinli 2, taranmış +6).
  // Merkezi Kredi (3 Aralık 2026): belge başına tek kademeli kesinti (merkezi-kredi-kesim-noktalari.test.ts).
  it("belge ücreti tek kesinti; taranmış sayfa için ayrı ücret yok", () => {
    const pdf = read("src/lib/documents/pdf-ingestion.ts");
    expect(pdf).toContain("chargeDocumentUpload");
    expect(pdf).not.toContain("DOCUMENT_SCAN_PAGE\", `document_scan");
    const route = read("src/app/api/documents/process/route.ts");
    expect(route).not.toContain("freeTier");
    expect(route).not.toContain("textPageUnits(");
  });

  it("harcanabilir hak Paket Kredisi + Ek Kredi'yi sayıyor (#243 hatası); önceden hazırlama yok (3 Aralık 2026)", () => {
    expect(read("src/lib/credits/spendable-server.ts")).toMatch(/period_credits, period_expires_at, bonus_topup_credits/);
    expect(read("src/app/api/learning/exam-prep/node/route.ts")).not.toContain("canAffordLesson(");
    expect(read("src/lib/learning/node/start.ts")).not.toContain("canAffordLesson(");
  });
});

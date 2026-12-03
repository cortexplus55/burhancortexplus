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

  it("hazırlık sınırı kurulumda ve okul kopyasında uygulanıyor; hedef puan kaydı sayılmıyor", () => {
    const limit = read("src/lib/billing/free-prep-limit.ts");
    expect(limit).toMatch(/\.neq\("exam_type", "hedef"\)/);
    for (const route of ["src/app/api/learning/exam-prep/create/route.ts", "src/app/api/school/route.ts"]) {
      expect(read(route)).toMatch(/if \(await freePrepLimitReached\(service, userId\)\)/);
    }
    expect(FREE_PREP_LIMIT_CODE).toBe("free_prep_limit");
    // kıyas ürünündeki gibi ders seçilince kapı: sihirbaz ve sohbet ikisi de.
    expect(read("src/components/parity/exam-create-wizard.tsx")).toMatch(/if \(prepLimitReached\) \{\s*openPaywall\(FREE_PREP_LIMIT_MESSAGE\)/);
    expect(read("src/components/parity/exam-create-chat.tsx")).toMatch(/if \(prepLimitReached\) \{/);
  });

  it("5 sayfa: PDF ve diğer belgeler kalan hak kadar işleniyor", () => {
    const pdf = read("src/lib/documents/pdf-ingestion.ts");
    expect(pdf).toMatch(/const remaining = await freePagesRemaining\(service, userId, documentId\);\s*if \(remaining === 0\) throw new Error\("free_page_limit"\);/);
    // Faz 2 (madde 5): ücretsiz hak sayfa SAYISIdır; seçilen aralığın başından sayılır, seçilen son sayfa tavandır.
    expect(pdf).toMatch(/const freeCap = remaining == null \? null : range\.start - 1 \+ remaining;/);
    expect(pdf).toMatch(/const pageCap = minCap\(freeCap \?\? paidCap, range\.end\);/);
    expect(pdf).toMatch(/page_count: Math\.max\(0, total - range\.start \+ 1\)/);
    expect(pdf).toMatch(/const total = cappedPageTotal\(read\.total, pageCap\);/);
    expect(pdf).toMatch(/source_page_count: read\.total/);
    const other = read("src/lib/rag/pipeline.ts");
    expect(other).toMatch(/if \(freeRemaining === 0\) return failAndRelease\("free_page_limit"\);/);
    expect(read("src/lib/documents/free-pages.ts")).toMatch(/\.in\("status", \["completed", "processing"\]\)/);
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
  it("ücretsizde belge işleme ders hakkından yemiyor; ücretlide sayfa başına", () => {
    const pdf = read("src/lib/documents/pdf-ingestion.ts");
    expect(pdf).toMatch(/if \(remaining === null\) \{\s*if \(!reservationId\) \{/);
    // Pencereli işleme (31 Ekim 2026): duraklayıp süren okuma kalan sayfalar için kendi ayırmasını açar.
    expect(pdf).toMatch(/reservationId = await ensureReservation\(service, userId, documentId, lease, affordable, firstPage\);/);
    expect(pdf).toMatch(/chargeNow\(service, userId, "DOCUMENT_SCAN_PAGE"/);
    const route = read("src/app/api/documents/process/route.ts");
    expect(route).toMatch(/const freeTier = \(await freePagesRemaining\(service, userId, doc\.id\)\) !== null;/);
    // Faz 4: metin sayfası ceil(n / 5) birim; önden ayrılan ilk birim kesinleşir, kalanı aynı anahtarla bir kez.
    expect(route).toMatch(/if \(!freeTier\) \{[\s\S]{0,400}const textUnits = textPageUnits\(/);
    expect(route).toMatch(/if \(textUnits >= 1\) \{\s*await commitCredits/);
    expect(route).toMatch(/chargeNow\(service, userId, "DOCUMENT_SCAN_PAGE", `document_scan_\$\{doc\.id\}`, result\.scannedPages \?\? 0\)/);
  });

  it("harcanabilir hak dönem hakkını da sayıyor (#243 hatası); önceden hazırlama yok (3 Aralık 2026)", () => {
    expect(read("src/lib/credits/spendable-server.ts")).toMatch(/free_allowance_remaining/);
    expect(read("src/app/api/learning/exam-prep/node/route.ts")).not.toMatch(/canAffordLesson\(/);
  });
});

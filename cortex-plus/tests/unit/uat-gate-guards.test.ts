import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { formatSourceSections, DOC_HEADING, GENERAL_HEADING } from "@/lib/ai/source-sections";
import { formatTry, formatTryWhole } from "@/lib/format";

/*
  UAT kapısında canlıda çıkmış üç hatanın bekçileri. Bunlar davranış değil
  kaynak testidir: değişiklik geri alınırsa aynı gün yakalansın.
*/

const read = (p: string) => readFileSync(p, "utf8");

describe("chat belge eki doğru kolonu okuyor", () => {
  const route = read("src/app/api/ai/chat/route.ts");
  it("document_pages.text_content seçiliyor, raw_text yok", () => {
    expect(route).toContain("text_content");
    expect(route).not.toMatch(/raw_text/);
  });
  it("istemci operationId gönderiyor", () => {
    const panel = read("src/components/chat/chat-panel.tsx");
    expect(panel).toMatch(/operationId,/);
    expect(panel).toContain("chatOperationIds");
  });
});

describe("quiz üretimi kredi sözleşmesi", () => {
  const route = read("src/app/api/learning/quiz/generate/route.ts");
  // Studio quizi sınav hazırlığıyla aynı doğrulanmış hattan geçiyor; kredi
  // ayırma o hattın içinde (generateJson → reserveCredits). Rota işlem
  // kimliğinden türeyen tek anahtarı veriyor.
  it("işlem kimliğinden anahtar veriyor, ham RPC ve Date.now anahtarı yok", () => {
    expect(route).toContain("generateExamQuiz(");
    expect(route).toMatch(/idempotencyKey = `quiz:\$\{operationId\}`/);
    expect(route).not.toContain('rpc("credit_reserve"');
    expect(route).not.toMatch(/Date\.now\(\)/);
    expect(route).toContain("operation_in_progress");
    expect(read("src/lib/ai/generate.ts")).toContain("reserveCredits(");
  });

  // Kredi v3 (24 Ekim 2026): Araçlar testi ders sayacından; 402'nin kodu (`free_lesson_limit`)
  // kapıya gitsin, düz `insufficient_credits` sayacı ve "Pazartesi" yenilenmesini kaybettiriyordu.
  it("402'de motorun ret kodunu olduğu gibi veriyor", () => {
    // Merkezi Kredi (3 Aralık 2026): standart 402 gövdesi (kod + eksik tutar).
    expect(route).toContain('errorResponse(402, outcome.error || "INSUFFICIENT_CREDITS", outcome.credit ?? {})');
    expect(route).not.toContain('if (outcome.status === 402) return errorResponse(402, "insufficient_credits")');
  });

  it("Studio quizi öğretmen test motorundan geçiyor (soruları önce kendi çözen denetim)", () => {
    expect(route).not.toContain("verifyEducationalContent");
    expect(read("src/lib/learning/exam-quiz-generate.ts")).toContain("runTeacherQuiz(");
    expect(read("src/lib/learning/teacher-quiz.ts")).toContain("HER SORUYU ÖNCE KENDİN");
  });

  // Canlı düello: "0° ile 360° arasında sin α = 0 olan kaç açı?" — uçlar
  // dahilse 3, değilse 1 ya da 2; anahtar 2 diyordu (30 Eylül 2026).
  it("test istemi aralık uçlarını açık yazdırıyor", () => {
    expect(read("src/lib/learning/teacher-quiz.ts")).toContain("uç noktaların dahil olup olmadığını açıkça yaz");
  });
});

describe("fiyat yüzeyleri tek utility", () => {
  it("abonelik kartlarında yerel lira/tl yardımcıları yok", () => {
    const cards = read("src/components/parity/subscription-cards.tsx");
    expect(cards).not.toMatch(/function lira\(/);
    expect(cards).not.toMatch(/function tl\(/);
    expect(cards).toContain("formatTryWhole(");
  });
  it("Plus aylık 59900 kuruş ₺599 görünür", () => {
    expect(formatTryWhole(59900).replace(/\s/g, "")).toBe("₺599");
    expect(formatTry(59900).replace(/\s/g, "")).toBe("₺599,00");
    expect(formatTryWhole(199900).replace(/\s/g, "")).toBe("₺1.999");
  });
});

// Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): ses ve sözlü uçlarında paket kilidi yok; kapı oturum + kredi.
describe("ses ve sözlü uçları paket kilidi taşımaz", () => {
  for (const [file, feature] of [
    ["src/app/api/learning/speech/route.ts", "speech"],
    ["src/app/api/learning/podcast/audio/route.ts", "podcast"],
    ["src/app/api/learning/oral/transcribe/route.ts", "oral_transcribe"],
  ] as const) {
    it(`${feature} özelliği ${file}`, () => {
      const src = read(file);
      expect(src).not.toContain(`requireFeature(entitlements, "${feature}")`);
      expect(src).not.toContain("isPremiumUser(");
    });
  }
});

describe("misafir öğrenme isteği AUTH_REQUIRED", () => {
  it("401 yanıtı kod taşıyor", () => {
    const src = read("src/lib/api/guards.ts");
    expect(src).toContain('AUTH_REQUIRED: "Bu işlem için giriş yapmalısın."');
    expect(src).toContain('return errorResponse(401, "AUTH_REQUIRED")');
  });
});

describe("entitlement sorgusu dönem bitişini SQL'de filtreler", () => {
  it("current_period_end filtresi var", () => {
    const src = read("src/lib/billing/entitlements.ts");
    expect(src).toMatch(/current_period_end\.gt\./);
  });
});

/*
  Vercel Hobby: en fazla 2 cron, her biri günde en fazla 1 kez. Üçüncü/saatlik
  cron eklendiği an tüm production deploy'lar reddediliyor ve bunu ne build ne
  test yakalıyor. Bu bekçi o hatayı push'tan önce kızartır.
*/
describe("vercel.json cron kotası (Pro, Kasım 2026)", () => {
  const cfg = JSON.parse(read("vercel.json")) as { crons?: { path: string; schedule: string }[] };
  const crons = cfg.crons ?? [];
  // Pro planda proje başına 100 cron, en sık dakikada bir (Vercel belgesi, 20 Kasım 2026). Sayı yine bilinçli tutulur:
  // her yeni cron ürün sahibinin kararıyla ve bu listeye adıyla eklenir.
  it("en fazla dört cron (Faz 13: kurucu sağlık kontrolü; Hazırlık Motoru Aşama 1, 12 Aralık 2026: iş kuyruğu işçisi)", () => {
    expect(crons.length).toBeLessThanOrEqual(4);
  });
  it("günlük işler günde bir kez; yaşam döngüsü 30, kurucu sağlık kontrolü 15 dakikada bir", () => {
    // Ürün sahibinin kararları: saatli gönderim için tek 30 dakikalık cron (Faz 6, 20 Kasım 2026); kurucu sağlık
    // kontrolü Pro planda 15 dakikada bir (Faz 13, 26 Kasım 2026). Başka sık cron eklenmez.
    for (const c of crons) {
      if (c.path === "/api/cron/lifecycle-notifications") {
        expect(c.schedule).toBe("*/30 * * * *");
        continue;
      }
      if (c.path === "/api/cron/founder-health-check") {
        expect(c.schedule).toBe("*/15 * * * *");
        continue;
      }
      // Hazırlık Motoru Aşama 1 (12 Aralık 2026): kalıcı iş kuyruğunun işçisi dakikada bir (planın kararı).
      if (c.path === "/api/cron/prep-jobs") {
        expect(c.schedule).toBe("* * * * *");
        continue;
      }
      const [minute, hour] = c.schedule.trim().split(/\s+/);
      expect(minute).toMatch(/^\d+$/);
      expect(hour).toMatch(/^\d+$/);
    }
    // Vergi hatırlatması ayrı cron değil: günlük turun (`subscription-renewal`) içinde.
    expect(crons.map((c) => c.path).sort()).toEqual([
      "/api/cron/founder-health-check",
      "/api/cron/lifecycle-notifications",
      "/api/cron/prep-jobs",
      "/api/cron/subscription-renewal",
    ]);
    expect(read("src/app/api/cron/subscription-renewal/route.ts")).toContain("runFounderTaxReminders(service, now)");
  });
  it("veri silme kuyruğu günlük abonelik işine bağlı", () => {
    const src = read("src/app/api/cron/subscription-renewal/route.ts");
    expect(src).toContain("processPendingDocumentDeletions(service)");
    expect(src).toContain("processPendingDeletionRequests(service)");
  });
});

/*
  29 Eylül 2026: fonksiyonlar iad1'de (Washington) çalışıyordu, Supabase ise
  Frankfurt'ta (eu-central-1). Bir sayfa 5–15 sorguyu art arda yapıyor ve her
  biri Atlantik'i gidip geliyordu: kayıtlı bir dersi yalnızca geri getiren
  istek 1,8–6,6 sn, tek sorguluk /api/streak 2,7 sn sürüyordu. Hobby planı tek
  bölgeye izin veriyor; o bölge veritabanının yanı olmalı.
*/
describe("vercel.json fonksiyon bölgesi", () => {
  it("fonksiyonlar Supabase'in yanında, Frankfurt'ta çalışıyor", () => {
    const cfg = JSON.parse(read("vercel.json")) as { regions?: string[] };
    expect(cfg.regions).toEqual(["fra1"]);
  });
});

/*
  Canlıda "PDF önizlemesi açılamadı": pdf.js worker adresi verilmemişti.
  Worker public/'e postinstall ile kopyalanır; component o yolu kullanır.
*/
describe("PDF önizleme worker yolu", () => {
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  // 1 Aralık 2026'dan beri Belgelerim önizlemesi de ortak görüntüleyiciyi kullanır; pdf.js tek yerde.
  const preview = read("src/components/parity/source-pdf-viewer.tsx");
  it("postinstall ve prebuild worker'ı kopyalar", () => {
    expect(pkg.scripts.postinstall).toContain("copy-pdf-worker");
    expect(pkg.scripts.prebuild).toContain("copy-pdf-worker");
  });
  it("component workerSrc'yi public yoluna bağlar", () => {
    expect(preview).toContain('GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"');
  });
  it("imzalı URL'e withCredentials göndermez (CORS * ile çakışır)", () => {
    expect(preview).toContain("getDocument({ url: signedUrl })");
    expect(preview).not.toMatch(/getDocument\([^)]*withCredentials/);
  });
  it("kopyalanan worker gitignore'da", () => {
    expect(read(".gitignore")).toContain("/public/pdf.worker.min.mjs");
  });
});

describe("karma modda kaynak bölümleri görsel ayrılır", () => {
  it("Belgeden / Genel bilgiden etiketleri başlığa dönüşür", () => {
    const out = formatSourceSections("Belgeden: Hücre zarı seçici geçirgendir [1].\n\nGenel bilgiden: Bu özellik osmoz için temeldir.");
    expect(out).toContain(DOC_HEADING);
    expect(out).toContain(GENERAL_HEADING);
    expect(out).toContain("[1]");
  });
  it("etiket yoksa metne dokunmaz", () => {
    const text = "Düz cevap.";
    expect(formatSourceSections(text)).toBe(text);
  });
});

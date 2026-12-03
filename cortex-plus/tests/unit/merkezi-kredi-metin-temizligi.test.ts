import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/*
  Bekçi (3 Aralık 2026, Merkezi Kredi metin temizliği): öğrenciye ya da ziyaretçiye gösterilen hiçbir metin eski
  ücretsiz katmanın ve adet vaadinin cümlelerini taşımaz. Yeni model: doğrulanmış hesaba 25 Kredi Hediye, paket
  Paket Kredisi verir, süresiz Ek Kredi alınır, paket bazlı özellik kilidi yok (`src/lib/credits/config.ts`).

  Taranan: `src/` altındaki .ts/.tsx dosyalarının YORUMSUZ hâli (eski kararları anlatan yorumlar tarihçedir).
  Taranmayan: e2e fikstürleri (`src/app/e2e`, senaryo verisi) ve kurucu/yönetici ekranları (`admin` klasörleri):
  öğrenciye görünmezler. Bilerek duran dizgiler `ALLOWED`'da dosya + ifade + gerekçeyle yazılıdır; listeye ekleme
  yapmak yerine metni değiştirin.
*/

const FORBIDDEN: { label: string; re: RegExp }[] = [
  // "İ" büyük harfi /i ile "i"ye eşlenmez: sınıf açıkça yazılır.
  { label: "İlk ders ücretsiz", re: /[iİ]lk ders(?:in)?(?: süresiz)? ücretsiz/i },
  { label: "İlk dersin süresiz", re: /[iİ]lk dersin süresiz/i },
  { label: "Kart gerekmez / Kart istemiyoruz", re: /(?:kredi )?kart(?:ı)? gerekmez|kart istemiyoruz|kart istenmez/i },
  // Yalnız metin olarak: "7.200" ya da "7200 kredi" (kodda 7200 sayısı başka bir ölçü olabilir).
  { label: "7.200 kredi", re: /7\.200|7200 kredi/i },
  { label: "~200 ders", re: /~\s?200 ders/i },
  { label: "310 test", re: /\b310 test/i },
  { label: "4.350 sohbet", re: /4\.350 sohbet/i },
  { label: "Plus'a özel", re: /plus['’]a özel/i },
  { label: "Sigma'ya özel", re: /sigma['’]ya özel/i },
  { label: "Sadece Plus / Sigma", re: /sadece (?:plus|sigma)\b/i },
  // "Cortex Plus'ta" ürün adıdır, kilit değil.
  { label: "Plus'ta (kilit)", re: /(?<!cortex )plus['’]ta\b/i },
  { label: "ücretsiz hesap = tek ders", re: /ücretsiz hesap\s*=\s*tek ders/i },
  { label: "günde 3 mesaj", re: /günde 3 mesaj/i },
  { label: "ayda 7 fotoğraf", re: /ayda 7 fotoğraf/i },
  { label: "tek hazırlık", re: /tek hazırlık/i },
  { label: "25 sayfa", re: /\b25 sayfa/i },
];

/**
 * Bilerek duran eşleşmeler.
 *
 * `owner` yoksa kalıcıdır (yasak ifadelerin kendisini listeleyen sabit) ve bekçi kullanılmayan satırı yakalar.
 * `owner` varsa eşleşme Merkezi Kredi geçişinde başka bir işin dosyasındadır (A1 kilit mantığı, A2 Soru Çöz /
 * Canlı Ses, A5 ödeme ve kredi göstergesi): o iş kendi metnini yeni modele çevirince satır buradan silinir.
 * Geçici satırlar için "kullanılmayan izin" düşmez (işler ayrı birleşir); temizlikte bu listeye bakın.
 */
const ALLOWED: { file: string; label: string; why: string; owner?: "A1" | "A2" | "A5" }[] = [
  { file: "src/lib/marketing/plan-copy.ts", label: "~200 ders", why: "RETIRED_QUOTA_PHRASES: yasak ifade listesinin kendisi" },
  { file: "src/lib/marketing/plan-copy.ts", label: "310 test", why: "RETIRED_QUOTA_PHRASES: yasak ifade listesinin kendisi" },
  { file: "src/lib/marketing/plan-copy.ts", label: "4.350 sohbet", why: "RETIRED_QUOTA_PHRASES: yasak ifade listesinin kendisi" },
  { file: "src/lib/marketing/plan-copy.ts", label: "İlk ders ücretsiz", why: "RETIRED_QUOTA_PHRASES: yasak ifade listesinin kendisi" },
  { file: "src/lib/marketing/plan-copy.ts", label: "Kart gerekmez / Kart istemiyoruz", why: "RETIRED_QUOTA_PHRASES: yasak ifade listesinin kendisi" },
  { file: "src/lib/marketing/plan-copy.ts", label: "7.200 kredi", why: "RETIRED_QUOTA_PHRASES: yasak ifade listesinin kendisi" },
  { file: "src/lib/marketing/plan-copy.ts", label: "Plus'ta (kilit)", why: "RETIRED_QUOTA_PHRASES ('Plus'ta sınırsız'): yasak ifade listesinin kendisi" },
  // Geçici: kilit mantığı (A1) kalkınca bu kapı ve rozet metinleri de gider.
  { file: "src/components/parity/exam-node/gates.ts", label: "Plus'ta (kilit)", why: "ücretsiz konu kapısı (free_topic_limit)", owner: "A1" },
  { file: "src/lib/learning/node/start.ts", label: "Plus'ta (kilit)", why: "ücretsiz konu kapısının sunucu cevabı", owner: "A1" },
  { file: "src/components/parity/exam-prep-home.tsx", label: "Plus'ta (kilit)", why: "yolda plan kilitli adımın erişilebilir adı (pathSkipKinds)", owner: "A1" },
  { file: "src/components/parity/prep-share-tools.tsx", label: "Plus'ta (kilit)", why: "sınav sabahı kâğıdı kilidi (plusOnlyLocked)", owner: "A1" },
  { file: "src/components/parity/tools-hub.tsx", label: "Plus'ta (kilit)", why: "sınav sabahı kâğıdı kilidi (plusOnlyLocked)", owner: "A1" },
  { file: "src/components/parity/video-lesson.tsx", label: "Plus'ta (kilit)", why: "video kilidi (PLUS_ONLY_ACTIONS)", owner: "A1" },
  // Geçici: Soru Çöz / Canlı Ses (A2).
  { file: "src/components/chat/realtime/realtime-voice-bar.tsx", label: "Plus'ta (kilit)", why: "canlı sesli öğretmen davet penceresi", owner: "A2" },
  { file: "src/components/parity/exam-node/open-screens.tsx", label: "Plus'ta (kilit)", why: "derste canlı ses kilidi notu", owner: "A2" },
  // Geçici: ödeme ve kredi göstergesi (A5).
  { file: "src/app/krediler/page.tsx", label: "Plus'ta (kilit)", why: "Kredi & Kullanım sayfası", owner: "A5" },
  { file: "src/lib/payments/subscription.ts", label: "Plus'ta (kilit)", why: "beta denemesi bitiş bildirimi ('Plus'ta kalmak')", owner: "A5" },
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "e2e" || name === "admin" || name === "node_modules") continue;
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

/** Blok ve satır yorumlarını atar; dizgi içindeki "https://" korunur (önünde ":" var). */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .split(/\r?\n/)
    .map((line) => line.replace(/(^|[^:"'`\\])\/\/.*$/, "$1"))
    .join("\n");
}

function findHits(root: string) {
  const hits: { file: string; label: string; line: string }[] = [];
  for (const full of walk(join(root, "src"))) {
    const file = relative(root, full).replace(/\\/g, "/");
    const code = stripComments(readFileSync(full, "utf8"));
    for (const line of code.split("\n")) {
      for (const rule of FORBIDDEN) {
        if (rule.re.test(line)) hits.push({ file, label: rule.label, line: line.trim().slice(0, 160) });
      }
    }
  }
  return hits;
}

describe("Merkezi Kredi metin temizliği", () => {
  const root = process.cwd();
  const hits = findHits(root);
  const allowed = (hit: { file: string; label: string }) =>
    ALLOWED.some((entry) => entry.file === hit.file && entry.label === hit.label);

  it("öğrenciye dönük kodda eski ücretsiz katman ve adet vaadi cümlesi yok", () => {
    const offending = hits.filter((hit) => !allowed(hit)).map((hit) => `${hit.file} · ${hit.label} · ${hit.line}`);
    expect(offending).toEqual([]);
  });

  it("izin listesinde kullanılmayan kalıcı satır yok (metin değişince satır silinir)", () => {
    const unused = ALLOWED.filter(
      (entry) => !entry.owner && !hits.some((hit) => hit.file === entry.file && hit.label === entry.label),
    );
    expect(unused.map((entry) => `${entry.file} · ${entry.label}`)).toEqual([]);
  });

  it("yorum ayıklayıcı dizgideki adresi korur, yorumu atar", () => {
    expect(stripComments('const a = "https://x"; // Plus\'a özel')).toBe('const a = "https://x"; ');
    expect(stripComments("/* Kart istemiyoruz */ const b = 1;")).toBe("  const b = 1;");
  });

  it("yasak ifade düzenleri doğru metni yakalar, masum metni geçirir", () => {
    const match = (text: string) => FORBIDDEN.filter((rule) => rule.re.test(text)).map((rule) => rule.label);
    expect(match("İlk dersin süresiz ücretsiz")).toContain("İlk dersin süresiz");
    expect(match("Kart istemiyoruz · İlk ders ücretsiz")).toEqual(
      expect.arrayContaining(["Kart gerekmez / Kart istemiyoruz", "İlk ders ücretsiz"]),
    );
    expect(match("Ayda 7.200 kredi")).toContain("7.200 kredi");
    expect(match("Podcast Plus'ta")).toContain("Plus'ta (kilit)");
    expect(match("25 Kredi Hediye · Hemen Başla")).toEqual([]);
    expect(match("Plus (₺599 / ay · 600 Kredi)")).toEqual([]);
    expect(match("Yalnızca Tek Ders Seç")).toEqual([]);
  });
});

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PLAN_CREDIT_GRANTS, STORE_TRIAL_DAYS, WELCOME_CREDITS, storeTrialCredits } from "@/lib/credits/config";
import { FEATURE_GRAPHIC, STORE_FRAMES, STORE_SIZES } from "../../scripts/magaza-gorselleri.mjs";

/*
  Mağaza sayfası paketi (L-7, 11 Aralık 2026). Mağaza metni bugün çalışan özellikten söz eder: kredi, fiyat ve süre
  dışında sayı yok; yorum, puan, kullanıcı sayısı ve abartı yok; görünür metinde "yapay zekâ" ve "AI" yok (yalnız iOS
  anahtar kelime seçeneği B'de, karar ürün sahibinde); sesli öğretmende sürüm etiketi yok. Görsel betiği sekiz kareyi mağazaların
  doğrulanmış ölçülerinde üretir.
*/

const root = path.resolve(__dirname, "../..");
const doc = readFileSync(path.join(root, "docs/delivery/MAGAZA-METINLERI.md"), "utf8");

function blocks(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const match of doc.matchAll(/<!-- magaza:([a-z0-9-]+) -->\n([\s\S]*?)\n<!-- \/magaza -->/g)) out[match[1]!] = match[2]!;
  return out;
}

const BLOCKS = blocks();
const VISIBLE = Object.entries(BLOCKS).filter(([key]) => !key.startsWith("ios-anahtar"));

/** Mağazalarda yazılamayan ya da bu üründe söylenmeyen ifadeler. */
const BANNED: [RegExp, string][] = [
  [/yapay\s*zek/i, "görünür metinde 'yapay zekâ' yok"],
  [/\bA\.?I\.?\b/, "görünür metinde 'AI' yok"],
  [/%\s*100|yüzde\s*yüz/i, "%100 sözü yok"],
  [/\b(1|bir)\s*numara\b|en\s+iyi|en\s+çok\s+tercih|lider|türkiye'?nin\s+en/i, "üstünlük iddiası yok"],
  [/★|⭐|\byıldızlı\b|\bpuan(ı|lı)?\s*\d|\b\d[\d.,]*\s*(yorum|değerlendirme)/i, "puan ve yorum yok"],
  [/\b\d[\d.]*\s*(bin|milyon)?\s*(öğrenci|kullanıcı|indirme|kişi)\b/i, "kullanıcı sayısı yok"],
  [/\b\d[\d.]*\+?\s*(ünite|konu|soru|araç|özellik|ders|kazanım|test|kart|podcast)\b/i, "kredi dışında adet yok"],
  [/sınırsız/i, "sınırsız sözü yok"],
  [/garanti/i, "garanti sözü yok"],
];

describe("mağaza metinleri", () => {
  it("bütün alanlar var ve mağazaların sınırları içinde", () => {
    const limits: Record<string, number> = {
      "ios-ad": 30,
      "ios-alt-baslik": 30,
      "play-baslik": 30,
      "ios-tanitim": 170,
      "play-kisa": 80,
      aciklama: 4000,
      "ios-anahtar-a": 100,
      "ios-anahtar-b": 100,
      yenilikler: 4000,
      abonelik: 4000,
    };
    for (const [key, limit] of Object.entries(limits)) {
      expect(BLOCKS[key], key).toBeTruthy();
      expect([...(BLOCKS[key] ?? "")].length, key).toBeLessThanOrEqual(limit);
    }
  });

  it("görünür metinde yasak ifade yok", () => {
    for (const [key, text] of VISIBLE) {
      for (const [pattern, reason] of BANNED) expect(text, `${key}: ${reason}`).not.toMatch(pattern);
    }
  });

  it("'yapay zeka' yalnız iOS anahtar kelime seçeneği B'de; A'da yok", () => {
    expect(BLOCKS["ios-anahtar-a"]).not.toMatch(/yapay\s*zek/i);
    expect(BLOCKS["ios-anahtar-b"]).toMatch(/yapay zeka/);
    for (const key of ["ios-anahtar-a", "ios-anahtar-b"]) expect(BLOCKS[key]).not.toMatch(/,\s|\s,/);
  });

  it("sesli öğretmen tanıtımında Beta etiketi görünmez", () => {
    for (const [key, text] of VISIBLE) {
      for (const match of text.matchAll(/sesli öğretmen/gi)) {
        const around = text.slice(match.index!, match.index! + 40);
        expect(around, key).not.toMatch(/beta/i);
      }
    }
  });

  it("satış kapalıyken herkese açık tanıtım ücret veya deneme vaat etmez", () => {
    const live = ["play-kisa", "ios-tanitim", "aciklama", "yenilikler"].map((key) => BLOCKS[key]).join(" ");
    expect(live).not.toMatch(/ücretsiz dene|Paket Kredisi|otomatik yenilenir|[0-9] TL|₺/i);
    expect(BLOCKS.aciklama).toContain("BİR KONUYU ÖĞREN");
    expect(BLOCKS.aciklama).toContain("SINAVA HAZIRLAN");
    expect(BLOCKS["ios-tanitim"]).toContain("sınav tarihi seçmeden");
    expect(Buffer.byteLength(BLOCKS["ios-anahtar-a"]!, "utf8")).toBeLessThanOrEqual(100);
  });

  it("Go tek seferliktir, aylık mağaza aboneliklerinden ayrıdır", () => {
    const go = BLOCKS.abonelik!.split("\n").find((line) => line.startsWith("Go (sinav_haftasi)"));
    expect(go).toContain("7 gün geçerli tek seferlik");
    expect(go).toContain("Otomatik yenilenmez");
    expect(go).not.toMatch(/otomatik yenilenir/i);
    expect(BLOCKS.abonelik).toContain("Pro (plus_monthly)");
    expect(BLOCKS.abonelik).toContain("Elite (sigma_monthly)");
  });

  it("fiyat, kredi, deneme ve hediye sayıları koddaki tek kaynakla aynı", () => {
    const all = `${BLOCKS.aciklama}\n${BLOCKS.abonelik}`;
    for (const plan of PLAN_CREDIT_GRANTS) {
      expect(BLOCKS.abonelik).toContain(`${plan.credits.toLocaleString("tr-TR")} Paket Kredisi`);
      expect(BLOCKS.abonelik).toContain(`${plan.priceTry.toLocaleString("tr-TR")} TL`);
    }
    expect(all).toContain(`${STORE_TRIAL_DAYS} gün ücretsiz deneme`);
    expect(BLOCKS.abonelik).toContain(`deneme boyunca ${storeTrialCredits()} Paket Kredisi`);
    expect(BLOCKS.abonelik).toContain(`${WELCOME_CREDITS} Kredi Hediye`);
    // Otomatik yenileme ve 24 saat kuralı, iptal yeri, Gizlilik ve Koşullar bağlantıları.
    expect(BLOCKS.abonelik).toMatch(/Pro ve Elite mağaza abonelikleri otomatik yenilenir/);
    expect(BLOCKS.abonelik).toMatch(/24 saat/);
    expect(BLOCKS.aciklama).toContain("https://cortexplus.app/gizlilik");
    expect(BLOCKS.aciklama).toContain("https://cortexplus.app/kullanim-kosullari");
  });
});

describe("mağaza görselleri betiği", () => {
  it("sekiz kare, iş emrindeki sıra, tek cümlelik başlık; her fikstür sayfası depoda var", () => {
    expect(STORE_FRAMES).toHaveLength(8);
    for (const frame of STORE_FRAMES as { path: string; title: string }[]) {
      expect(frame.title.split(/[.!?]\s/).length, frame.title).toBe(1);
      expect([...frame.title].length).toBeLessThanOrEqual(60);
      for (const [pattern, reason] of BANNED) expect(frame.title, reason).not.toMatch(pattern);
      const page = frame.path.split("?")[0]!.replace(/^\/e2e\//, "");
      expect(existsSync(path.join(root, "src/app/e2e", page, "page.tsx")), frame.path).toBe(true);
    }
    expect((STORE_FRAMES as { title: string }[]).find((frame) => /sesli öğretmen/i.test(frame.title))?.title).toBe("Sesli öğretmenle konuş");
  });

  it("ölçüler mağazaların yardım sayfalarıyla aynı (11 Aralık 2026)", () => {
    const sizes = (STORE_SIZES as { id: string; width: number; height: number; device: { width: number; height: number; scale: number } }[]).map(
      (size) => `${size.id}:${size.width}x${size.height}`,
    );
    expect(sizes).toEqual(["ios-6.9:1320x2868", "ios-6.5:1284x2778", "android:1080x1920"]);
    expect(FEATURE_GRAPHIC).toEqual({ width: 1024, height: 500 });
    for (const size of STORE_SIZES as { width: number; height: number }[]) {
      expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(320);
      expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(3840);
    }
  });

  it("çıktı JPEG (saydamlık yok) ve depoya girmez", () => {
    const script = readFileSync(path.join(root, "scripts/magaza-gorselleri.mjs"), "utf8");
    expect(script).toContain('type: "jpeg"');
    expect(script).not.toMatch(/type:\s*"png"[^)]*path:/);
    expect(readFileSync(path.join(root, ".gitignore"), "utf8")).toContain("/store-assets/");
  });
});

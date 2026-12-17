import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
  Depodaki devir belgesi ve denetim raporları (17 Aralık 2026). Depo herkese açık: bu belgelere sır, bağlantı adresi,
  kişi e-postası ya da canlıdan satır yazılmaz. Salt okunur denetim betiği gerçekten salt okunur kalır.
*/
const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const DOCS = [
  "../DEVIR.md",
  "docs/delivery/HUKUKI-METIN-UYUMU-17-ARALIK.md",
  "docs/delivery/BUTUNLESIK-AKIS-DENETIMI.md",
];

describe("devir belgesi", () => {
  const devir = read("../DEVIR.md");

  it("istenen bölümlerin hepsi var", () => {
    for (const heading of [
      "## 1. Proje ve mimari",
      "## 2. Açık PR'lar",
      "## 4. CI ve test durumu",
      "## 5. Göçler",
      "## 6. Bayraklar",
      "## 7. Bekleyen cihaz testleri",
      "## 8. Ürün sahibinin açık onayını bekleyenler",
      "## 9. Sıradaki işler",
      "## 10. Bu belge nasıl güncel kalır",
    ]) {
      expect(devir, heading).toContain(heading);
    }
    expect(devir).toMatch(/\*\*main:\*\* `[0-9a-f]{7,40}`/);
    expect(devir).toMatch(/Son güncelleme:\*\* \d{1,2} \S+ 20\d\d/);
  });

  it("12 bekleyen göçün hepsi adıyla yazılı", () => {
    const names = [...devir.matchAll(/`(2026121[27]\d{6}_[a-z0-9_]+)`/g)].map((match) => match[1]);
    expect(new Set(names).size).toBe(12);
  });
});

describe("herkese açık belgelerde sır ve kişisel veri yok", () => {
  for (const path of DOCS) {
    it(path, () => {
      const text = read(path);
      expect(text).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}/); // JWT
      expect(text).not.toMatch(/\bsk-[A-Za-z0-9_-]{16,}/); // model anahtarı
      expect(text).not.toMatch(/\b(sb_secret|sbp|ghp|gho|re)_[A-Za-z0-9]{16,}/);
      expect(text).not.toMatch(/postgres(ql)?:\/\/[^\s`]+:[^\s`]+@/); // parolalı bağlantı adresi
      expect(text).not.toMatch(/[A-Za-z0-9._%+-]+@(gmail|hotmail|outlook|yahoo|icloud)\.[a-z]+/i);
      expect(text).not.toMatch(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/); // satır kimliği
      expect(text).not.toMatch(/—/); // uzun tire yok
    });
  }
});

describe("akış bağı denetim betiği", () => {
  const sql = read("scripts/akis-baglanti-denetimi.sql");
  const body = sql.split("\n").filter((line) => !line.trimStart().startsWith("--")).join("\n");

  it("salt okunur ve yalnız sayı döndürür", () => {
    expect(body).toContain("BEGIN TRANSACTION READ ONLY;");
    expect(body.trimEnd().endsWith("ROLLBACK;")).toBe(true);
    expect(body).not.toMatch(/\b(insert|update|delete|alter|drop|create|truncate|grant)\b/i);
    expect(body).toMatch(/SELECT sira, asama, adet, bagsiz, aciklama FROM satir/);
    expect(body).not.toMatch(/\b(email|full_name|question_text|content_md|first_wrong_answer)\b/);
  });

  it("senaryonun her aşaması ölçülüyor", () => {
    for (const stage of ["kaynak belge", "ders", "podcast", "cevap kanıtı", "konu hâkimiyeti", "günü gelen tekrar sorusu", "öğretmen sohbeti", "yeniden çözülen adım", "çalışılan ayrı gün"]) {
      expect(body, stage).toContain(`'${stage}`);
    }
  });
});

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/*
  Cihaz kontrol listesi (L-9B, 11 Aralık 2026). Lansman iş emrinin saydığı her konu listede bir satır olmalı ve her
  satırda iki telefon sütunu (iPhone, Android) bulunmalı; konu silinirse ya da sütun kayarsa kurucu o satırı sınamadan
  lansmana gidebilir. Belgenin son bölümü açık işlerin tek tablosu.
*/

const DOC = readFileSync(path.resolve(__dirname, "../../docs/delivery/CIHAZ-KONTROL-LISTESI.md"), "utf8");

const REQUIRED = [
  "İlk açılış akışı",
  "Apple ile devam et",
  "Google ile devam et",
  "E-posta ile kayıt",
  "Hediye kredi",
  "Fotoğraf",
  "Hazır müfredat",
  "İlk dersin anında açılması",
  "Test",
  "Kart",
  "Doğru/Yanlış",
  "Bekleme ekranı",
  "mikrofon izni **reddi**",
  "Araya girme",
  "Halkaya dokunma",
  "Küçültme",
  "Arka plan",
  "Hediye 2 dakika",
  "Sesli oku",
  "Podcast",
  "Bildirim izni",
  "Deneme bildirimi",
  "Yerel hatırlatma",
  "Uygulama kilidi",
  "Android geri tuşu",
  "iPhone kenardan geri",
  "Klavye",
  "Widget",
  "Paylaşım kartı",
  "sandbox",
  "Hesap silme",
  "Çevrimdışı ekranı",
  "Zorunlu güncelleme ekranı",
];

describe("cihaz kontrol listesi", () => {
  it("iş emrinin saydığı her konu listede", () => {
    const lower = DOC.toLocaleLowerCase("tr");
    const missing = REQUIRED.filter((item) => !lower.includes(item.toLocaleLowerCase("tr")));
    expect(missing).toEqual([]);
  });

  it("her kontrol satırında iPhone ve Android sütunu (işaret kutusu ya da '—') var", () => {
    const rows = DOC.split("\n").filter((line) => /^\| \d+\.\d+ \|/.test(line));
    expect(rows.length).toBeGreaterThan(60);
    for (const row of rows) {
      const cells = row.split("|").slice(1, -1).map((cell) => cell.trim());
      expect(cells, row).toHaveLength(6);
      expect(["[ ]", "—"], row).toContain(cells[3]);
      expect(["[ ]", "—"], row).toContain(cells[4]);
    }
  });

  it("satır numaraları bölüm içinde tekrarsız", () => {
    const numbers = DOC.split("\n")
      .map((line) => /^\| (\d+\.\d+) \|/.exec(line)?.[1])
      .filter(Boolean);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("son bölüm açık işleri üç durumla tek tabloda topluyor", () => {
    const tail = DOC.slice(DOC.indexOf("## Son durum"));
    expect(tail.length).toBeGreaterThan(100);
    for (const status of ["Otomatik sınandı", "Cihazda sınanacak", "Açık"]) expect(tail).toContain(status);
  });
});

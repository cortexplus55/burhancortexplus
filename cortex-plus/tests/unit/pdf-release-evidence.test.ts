import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { extractText } from "@/lib/documents/extract-text";
import { pageFacts, pageLesson } from "@/lib/learning/local-practice/page-lesson";

const fixture = (name: string) => readFile("tests/fixtures/" + name);
const pdf = "application/pdf";

it("Newton notu okunuyor ama üç gerekçeli soru yok, fizik dersini başka belgeden kurmaz", async () => {
  const bytes = await fixture("feature-audit/Fizik-Newtonun-Hareket-Yasalari.pdf");
  const { pages } = await extractText(bytes, pdf, 1, 1);
  const text = pages[0].replace(/\s+/gu, " ");
  expect(text).toMatch(/sağa 30 N, sola 12 N.*sağa doğru 18 N/);
  expect(text).not.toMatch(/Soru 1 *:|Gerekçe *:/);
  expect(await pageLesson(bytes, "not.pdf", 1)).toBe("insufficient");
}, 30_000);

it("AYT fasikülünde 65 sayfa gerçekte okunur, genel ders için olmayan örnek dayatılmaz", async () => {
  const bytes = await fixture("sinav-seti/AYT-Biyoloji-Insan-Fizyolojisi.pdf");
  const { ok, total, pages } = await extractText(bytes, pdf);
  expect([ok, total, pages.filter(s => s.trim()).length]).toEqual([true, 65, 65]);
  const text = (n: number) => pages[n - 1].replace(/\s+/gu, " ");
  expect(text(2)).toContain("Sistemler Arası Bağlantı Haritası");
  expect(text(21)).toContain("Testosteron");
  expect(text(36)).toContain("Sindirim Sistemi");
  expect(text(42)).toContain("Safra");
  expect(text(65)).toContain("Sistemler Birlikte Çalışır");
  for (const n of [1, 65]) {
    expect((await extractText(bytes, pdf, n, 1)).pages).toEqual([pages[n - 1]]);
    expect(await pageLesson(bytes, "fotosentez.pdf", n)).toBe("insufficient");
  }
}, 30_000);

it("farklı biyoloji notundaki tanım ve denklem birlikte kanıt olur, solunum ve evreler karışmaz", async () => {
  const bytes = await fixture("feature-audit/Biyoloji-Fotosentez-ve-Solunum.pdf");
  const { total, pages } = await extractText(bytes, pdf);
  expect(total).toBe(3);
  expect(pages[1]).toContain("tilakoit");
  expect(pages[2]).toContain("Fermantasyon");
  const source = pages[0].replace(/\s+/gu, " ");

  for (const n of [2, 3]) expect(await pageLesson(bytes, "not.pdf", n)).toBe("insufficient");
  const result = await pageLesson(bytes, "not.pdf", 1);
  if (typeof result === "string") throw Error(result);
  const { lesson, definition } = result;
  expect(lesson.screens.map(s => s.source)).toEqual(Array(2).fill({ file: "not.pdf", page: 1 }));
  expect(lesson.screens.map(s => s.blocks[0].type)).toEqual(["text", "example"]);
  expect(definition.conceptId).toBe("light-as-energy");
  expect(source).toContain(pageFacts(source)!.intro);
  expect(lesson.screens[1].blocks[0]).toMatchObject({ example: { solution: expect.stringContaining("enerji sağlar") } });
  expect(JSON.stringify(lesson)).not.toMatch(/fırın|su bitkisi|örtülü|yeşil ışıkta|fermantasyon/i);
  expect(definition.transfer.check.prompt).toMatch(/örtülü/);
}, 20_000);

it("taranmış dosya ve eksik sayfa açık durum döndürür", async () => {
  const bytes = await fixture("ccitt-scan-3page.pdf");
  expect(await pageLesson(bytes, "not.pdf", 1)).toBe("no_text");
  expect(await pageLesson(bytes, "not.pdf", 4)).toBe("page_missing");
}, 15_000);

it("tanım ve denklem birbirini doğrulamalı, farklı yazım ve katsayılar karışmamalı", () => {
  const claim = "Fotosentez bitkilerin güneş enerjisini kullanarak su ve karbondioksitten glikoz ürettiği süreçtir.";
  const equation = "6CO2 + 6H2O -> (ışık) -> C6H12O6 + 6O2";
  const valid = claim + " " + equation;
  expect(pageFacts(valid)?.intro).toBe(claim);
  for (const text of [
    equation, claim, equation + " " + claim, valid.replace("6O2","5O2"), valid.replace("6CO2","16CO2"),
    valid.replace("ışık","karanlık"), valid + " " + equation, valid + " " + claim,
    "Bu iddia yanlış. " + valid, valid + " Işık şekere dönüşür.", valid + " Şeker → su",
    valid.replace("glikoz","oksijen"), claim + " ".repeat(3) + "Ek bilgi. ".repeat(32) + equation,
  ]) expect(pageFacts(text)).toBeUndefined();
});

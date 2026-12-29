import { expect, it } from "vitest";
import { notebookLines, notebookPages } from "@/lib/tutor/realtime/notebook-pages";
import { spokenSignLine } from "@/lib/tutor/realtime/lesson-point";

it("tam sığan adımı bölmez, önceki sonucun yerini yeni sayfada ayırır", () => {
  expect(notebookPages([60,60,60],200,10)).toEqual([0]);
  expect(notebookPages([70,70,70,70],210,10)).toEqual([0,2,3]);
});
it("büyük metni korur, ölçüm gelmeden boş sayfa oluşturmaz", () => {
  expect(notebookPages([260,60,40],190,10)).toEqual([0,1,2]);
  expect(notebookPages([0,60,40],70,10)).toEqual([0]);
});

it("4.3 · tek satırda sayıyla biten işlemleri ayrı adımlara ayırır, yalnız işaret edilen işlemi seçer", () => {
  const rows = Array.from({ length: 16 }, (_, i) => "Toplama adımı " + (i + 1) + ": " + i + " + 1 = " + (i + 1) + ".");
  expect(notebookLines(rows.join(" "))).toEqual(rows);
  expect(notebookLines(rows.join("\n"))).toEqual(rows);
  expect(notebookLines("1+2=3. 3+4=7. 7−5=2.")).toEqual(["1+2=3.", "3+4=7.", "7−5=2."]);
  expect(spokenSignLine("Buradaki eksi neden geldi?", "1+2=3. 3+4=7. 7−5=2.")).toBe("7−5=2.");
});

it("4.3 · ondalıkları, tarihleri, sıra sayılarını ve tamamlanmamış ifadeleri ayırmaz", () => {
  for (const line of [
    "2.5 + 0.5 = 3.", "2,5 + 0,5 = 3.", "1. Dünya Savaşı 1914 yılında başladı.",
    "Tarih 29.12.2026 olarak kaydedildi.", "Son gün 29. Aralık 2026.",
    "1. adım: 2 + 1 = 3. 2. adım için bekle.", "3 + 2 = 5. sınıf sorusu.",
    "x = 3. 14 + 2", "x = 1. y = (x + 2) / 3.", "1. madde, 3. fıkra.",
  ]) expect(notebookLines(line)).toEqual([line]);
});

import { describe, expect, it } from "vitest";
import { parseNumberResponse } from "@/lib/learning/number-response";

describe("Ders içi sayısal yanıt", () => {
  const prompt = "2 ölçü meyveye 3 ölçü su katılıyor. Aynı tat için 6 ölçü meyveye kaç ölçü su gerekir?";

  it.each([
    ["Dokuz ölçü su gerekir.", "9", prompt, "9"],
    ["On iki dakika", "12", "Yol kaç dakika sürer?", "12"],
    ["İki bin yüz kırk üç", "2143", "Nüfus kaç kişidir?", "2143"],
    ["Eksi yirmi bir", "-21", "Sonuç kaçtır?", "-21"],
    ["Sıfır virgül sıfır beş mol", "0.05 mol", "Miktar kaç mol?", "0.05 mol"],
    ["0,5 mol", "0.5 mol", "Miktar kaç mol?", "0,5 mol"],
    ["0,5", "0.5 mol", "Miktar kaç mol?", "0,5"],
    ["Cevap: −3 m/s².", "-3 m/s²", "İvme nedir?", "-3 m/s²"],
    ["8³", "512", "Üslü yaz.", "8³"],
    ["512", "8³", "İşlemin sonucu nedir?", "512"],
    ["9", "8", "Kaç gün?", "9"],
    ["sıfır", "0", "Sonuç kaç?", "0"],
  ])("%s yanıtını anahtara uydurmadan ayrıştırır", (input, expected, question, value) => {
    expect(parseNumberResponse(input, expected, question)).toEqual({ kind: "value", value });
  });

  it.each([
    "9 cm", "Dokuz ölçü meyve", "dokuz sekiz", "9 ya da 10", "9, 10", "9 + 3", "9/2", "9 kg 3", "9³ 2",
    "Bilmiyorum", "Sanırım 9", "9 olabilir.", "9 mu?", "9, çünkü", "9, çünkü bilmiyorum.", "9 değil.", "9-10",
  ])("%s için tahminde bulunmaz", (input) => {
    expect(parseNumberResponse(input, "9", prompt)).toEqual({ kind: "clarify" });
  });

  it("kesrin payı veya üslü ifadenin tabanı birimsiz kısmi yanıt değildir", () => {
    expect(parseNumberResponse("3", "3/5", "Oran nedir?")).toEqual({ kind: "clarify" });
    expect(parseNumberResponse("2,0", "2³", "Sonuç nedir?")).toEqual({ kind: "value", value: "2,0" });
  });

  it("doğru veya yanlış gerekçeyi ayrıca değerlendirilmek üzere saklar", () => {
    for (const reasoning of ["ikisini de üçle çarptım", "6 ile 3'ü topladım"]) {
      expect(parseNumberResponse(`9, çünkü ${reasoning}.`, "9", prompt)).toEqual({ kind: "value", value: "9", reasoning });
    }
  });
});

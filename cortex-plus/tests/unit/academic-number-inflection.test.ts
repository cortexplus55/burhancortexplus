import { expect, it } from "vitest";
import { verbalizeAcademicTextForTurkishSpeech as speak } from "@/lib/speech/academic-to-turkish-speech";

it.each([
  ["12'yi 3'e böl", "on ikiyi üçe böl"],
  ["12’yi 3’e böl.", "on ikiyi üçe böl."],
  ["Önce 24'ü 8'e böl.", "Önce yirmi dördü sekize böl."],
  ["4'ü 4'e böl.", "dördü dörde böl."],
  ["4'ten 3'ü çıkar.", "dörtten üçü çıkar."],
  ["4’ün karesi", "dördün karesi"],
  ["6'yı 7'yle çarp.", "altıyı yediyle çarp."],
  ["0'ı 20'ye bölelim.", "sıfırı yirmiye bölelim."],
  ["8'in 9'a oranı", "sekizin dokuza oranı"],
  ["30'un 40'a oranı", "otuzun kırka oranı"],
  ["100'den 2'yi çıkar.", "yüzden ikiyi çıkar."],
  ["2024'te", "iki bin yirmi dörtte"],
  ["(2'nin yarısı)", "(ikinin yarısı)"],
])("seslendirmede tam sayının hâl eki okunur · %s", (text, spoken) => {
  expect(speak(text)).toBe(spoken);
  expect(speak(spoken)).toBe(spoken);
});

it.each([
  "2-3'e", "2–3’e", "1.234'ü", "1,4'ü", "0.3'e", "1e-3'e", "1E3'e", "A12'yi", "x4'e", "2026/12/4'ü",
  "04'ü", "10004'ü", "12'yeşil", "3'üncü", "4'de", "12'i", "2'e", "3'ye", "4'üymüş", "20'li", "3'teki",
])("belirsiz bağlamı veya uyumsuz eki kendisi değiştirmez · %s", text => {
  expect(speak(text)).toBe(text);
});

it.each([
  ["10^3'e", "10 küp 'e"],
  ["1/3'e", "1 bölü 3'e"],
  ["2 - 3'e", "2 eksi 3'e"],
  ["1e−3'e", "1e eksi 3'e"],
])("işlemdeki son rakam ayrı tam sayı sayılmaz · %s", (text, previous) => {
  expect(speak(text)).toBe(previous);
});

it("TeX aralığı aritmetik parantezde çarpanı, birimde yalnız boşluğu ifade eder", () => {
  expect(speak(String.raw`\(2\,(6+4)=20\) cm`)).toBe("2 çarpı (6 artı 4) eşittir 20 santimetre");
  expect(speak(String.raw`\(20\,cm\)`)).toBe("20 santimetre");
  expect(speak(String.raw`\(9{,}8\)`)).toBe("9,8");
});

import { it, expect } from "vitest";
import { sourceDisagreement } from "@/lib/ai/source-disagreement";
const a = { documentId: "a", documentName: "Deney.pdf", pageNumber: 7, content: "Ortam sıcaklığı: −3,5 °C." };
const b = { ...a, documentId: "b", pageNumber: 4, content: "Ortam sıcaklığı = 3,5 °C." };
const query = "Ortam sıcaklığı nedir?";
it("aynı adlı iki belgenin işaretleri ve sayfaları korunur", () => {
  expect(sourceDisagreement(query, [a, b])).toMatchObject({
    first: { page: a, value: "−3,5 °C" }, second: { page: b, value: "3,5 °C" },
  });
});
it.each([{ content: "Ortam sıcaklığı: -3.50 °C." }, { content: "Ortam sıcaklığı: 38 °F." },
  { pageNumber: null }, { documentId: "a" }, { documentId: " a " }, { documentId: " " }, { content: "Çözelti sıcaklığı: 45 °C." },
  { content: "Ortam sıcaklığı: 4-6 °C." }])("eşdeğer, eksik ve karşılaştırılamayan satırlarda tahmin yok", patch => {
    expect(sourceDisagreement(query, [a, { ...b, ...patch }])).toBeNull();
  });
it("başka bir soruda aynı satırı öne çıkarmaz", () => {
  expect(sourceDisagreement("Deney ne zaman yapıldı?", [a, b])).toBeNull();
});

function compare(left: string, right: string, title = "Deney süresi") {
  return sourceDisagreement(`Yalnız notlarımda ${title} nedir?`, [
    { ...a, content: `${title}: ${left}.` },
    { ...b, content: `${title} = ${right}.` },
  ]);
}

it.each([
  ["45 dk", "60 dakika", "Deney süresi"],
  ["45 DK", "60 DAKİKA", "Deney süresi"],
  ["1 saat", "45 dk", "Deney süresi"],
  ["1.5 kg", "1450 g", "Numune kütlesi"],
  ["1,5 kilogram", "1 650 gram", "Numune kütlesi"],
  ["−0,25 m", "25 cm", "Seviye farkı"],
  ["0,29 kg", "291 g", "Numune kütlesi"],
  ["% 35", "36 %", "Başarı oranı"],
  ["999999.9999 kg", "999999 mg", "Numune kütlesi"],
])("K087 · %s ve %s uyuşmazlığında iki özgün ölçü ve sayfa korunur", (left, right, title) => {
  const result = compare(left, right, title);
  expect(result).toMatchObject({
    first: { value: left, page: { documentId: "a", pageNumber: 7 } },
    second: { value: right, page: { documentId: "b", pageNumber: 4 } },
  });
  expect(() => JSON.stringify(result)).not.toThrow();
});

it.each([
  ["1 saat", "60 dk"], ["1,25 saat", "75 dakika"], ["1 sa", "3600 sn"],
  ["45 dk", "45 dakika"], ["90 saniye", "1.5 dk"], ["−30 sn", "-0,5 dakika"],
  ["1.5 kg", "1500 g"], ["1,5 kilogram", "1 500 gram"], ["0,29 kg", "290 g"],
  ["0,0001 kg", "100 mg"], ["2500 mg", "2.50 g"], ["0,29 km", "290 m"],
  ["1 metre", "1000 mm"], ["5 cm", "50 milimetre"], ["+1,05 kPa", "1050 Pa"],
  ["% 20", "20 %"], ["− 3,5 ° C", "-3.50 °C"], ["12,5 km / sa", "12.5 km/sa"],
])("eşdeğer değerlerde yanlış uyarı yok · %s ve %s", (left, right) => {
  expect(compare(left, right)).toBeNull();
  expect(compare(right, left)).toBeNull();
});

it.each([
  ["45 dakika", "90 g"], ["10 mg", "10 Mg"], ["2 m", "4 M"], ["5 pA", "10 Pa"],
  ["45", "60 dakika"], ["45–50 dk", "60 dakika"], ["45 ± 2 dk", "60 dakika"],
  ["1 saat 15 dk", "40 dk"], ["1 ay", "28 gün"], ["1 yıl", "300 gün"],
  ["1.500 kg", "1500 kg"], ["1,500 kg", "1500 g"], ["10 kg", "%10 g"],
  ["1/2 saat", "35 dk"], ["3e2 g", "301 gram"], ["33 mil", "1 kilometre"],
  ["5 °C", "75 °F"], ["12 km/sa", "10 m/s"], ["45 - 80", "50"],
])("belirsiz değer ve desteklenmeyen dönüşümden sonuç çıkarmaz · %s ve %s", (left, right) => {
  expect(compare(left, right)).toBeNull();
  expect(compare(right, left)).toBeNull();
});

it("PDF boşluklarını birleştirir, başlıkla ilgisiz sayıları ve başka satırları taşımaz", () => {
  const first = { ...a, content: "Başka bir konu.\r\nDeney\t  süresi\u00a0: 45\u202fdk.\nDeney sıcaklığı: 9 °C." };
  const second = { ...b, content: "Deney süresi\u2009=\t60 dakikadır.\nDeney sıcaklığı: 10 °C." };
  expect(sourceDisagreement("Deney süresi kaç dakika?", [first, second])).toMatchObject({
    first: { page: first, value: "45 dk", amount: 45 }, second: { page: second, value: "60 dakika", amount: 60 },
  });
  expect(sourceDisagreement("Deney süresi kaç dakika?", [
    { ...first, content: "Deney süresi:\n45 dakika" }, second,
  ])).toBeNull();
});

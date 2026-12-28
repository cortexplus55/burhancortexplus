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
  ["45 dakika", "1 saat", "Süre"],
  ["250 mL", "500 mL", "Çözelti hacmi"],
  ["0,25 litre", "300 ml", "Hacim"],
  ["1,5 L", "1499 MİLİLİTRE", "Numune hacmi"],
  ["250 mililitre", "0,26 l", "Çözelti hacmi"],
  ["2 dL", "25 cL", "Hacim"],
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

it.each([
  ["0,25 L", "250 mL"], ["1 litre", "1000 mililitre"], ["0,29 l", "290 ml"],
  ["1,25 LİTRE", "1 250 mL"], ["25 cL", "2,5 desilitre"],
])("hacimde eşdeğer ölçüler uyarı üretmez · %s ve %s", (left, right) => {
  expect(compare(left, right, "Çözelti hacmi")).toBeNull();
  expect(compare(right, left, "Hacim")).toBeNull();
});

it.each([
  ["250 ML", "500 mL"], ["250 Ml", "500 ml"], ["0,25 L", "300 mg"],
  ["250 mL", "1 mL/s"], ["1,500 L", "150 mL"], ["250–300 mL", "500 mL"],
])("hacim simgesi, boyut veya değer belirsizse kıyaslamaz · %s ve %s", (left, right) => {
  expect(compare(left, right, "Çözelti hacmi")).toBeNull();
});

it("tek sözcüklü ölçü başlığı için sorunun bağlamını ve iki sayfayı korur", () => {
  const notes = [{ ...a, content: "SÜRE: 45 dakika." }, { ...b, content: "Süre = 1 saat." }];
  expect(sourceDisagreement("İki notta süre kaç dakika?", notes)).toMatchObject({
    first: { page: notes[0], value: "45 dakika" }, second: { page: notes[1], value: "1 saat" },
  });
  for (const question of ["Kalan süre kaç dakika?", "Süre sınırı nedir?", "Süre değil, hacim kaç?", "Süreç nasıl ilerler?", "Notlarımda süre kaç litre?"]) {
    expect(sourceDisagreement(question, notes)).toBeNull();
  }
});

it.each([
  ["Sayfa", "7", "8"], ["Değer", "20 mL", "30 mL"], ["Süre", "10", "20"],
  ["Süre", "10 g", "20 g"], ["Hacim", "1 dk", "2 dk"],
])("tek sözcüklü %s için başlık ve birim belli bir ölçüyü göstermeli", (title, left, right) => {
  expect(compare(left, right, title)).toBeNull();
});

it("aynı nottaki birden fazla süre arasından seçim yapmaz", () => {
  const notes = [{ ...a, content: "Süre: 45 dakika." }, { ...b, content: "Süre: 1 saat." },
    { ...a, pageNumber: 8, content: "Süre: 1 saat." }];
  expect(sourceDisagreement("Süre kaç dakika?", notes)).toBeNull();
  expect(sourceDisagreement("Süre kaç dakika?", notes.reverse())).toBeNull();
});

it("kısa başlık sorusunda birim simgesinin harf büyüklüğünü korur", () => {
  const notes = [{ ...a, content: "Basınç: 100 Pa." }, { ...b, content: "Basınç: 200 Pa." }];
  expect(sourceDisagreement("Basınç kaç Pa?", notes)).toBeTruthy();
  expect(sourceDisagreement("Basınç kaç pA?", notes)).toBeNull();
});

it("açık bir başlık olmayan kısa ifadeleri alıntılamaz", () => {
  expect(sourceDisagreement("Süre kaç dakika?", [
    { ...a, content: "Süre 45 dakika." }, { ...b, content: "Süre: 60 dakika." },
  ])).toBeNull();
});

it("K087 · hacim birimi değişince yalnız iki ayrı kaynaktaki farklı ölçüleri kendi sayfalarıyla gösterir", () => {
  // Bir litreye karşılık gelen sayılar. Uygulamadaki dönüşüm tablosundan bağımsızdır.
  const units = Object.entries({
    mL: 1000, ml: 1000, mililitre: 1000, cL: 100, cl: 100, santilitre: 100,
    dL: 10, dl: 10, desilitre: 10, L: 1, l: 1, litre: 1,
  });
  for (const title of ["Hacim", "Çözelti hacmi"]) {
    for (const [unit, one] of units) {
      const left = `${one} ${unit}`;
      const first = { ...a, content: `${title}: ${left}` };
      for (const [other, scale] of units) {
        for (const litres of [1, 2]) {
          const right = `${litres * scale} ${other}`;
          for (const documentId of [a.documentId, b.documentId]) {
            const second = { ...b, documentId, content: `${title}: ${right}` };
            const actual = sourceDisagreement(`${title} nedir?`, [first, second]);
            const check = expect(actual, `${title} · ${left} / ${right} · belge ${documentId}`);
            if (litres === 1 || documentId === a.documentId) check.toBeNull();
            else check.toMatchObject({ first: { page: first, value: left }, second: { page: second, value: right } });
          }
        }
      }
    }
  }
});

it("K087 · ters çevrilmiş eğim oranını yakalar, değişkenleri ve bağlamı birbirine karıştırmaz", () => {
  const left = { ...a, content: "Eğim: Δy / Δx" };
  const right = { ...b, content: "Eğim = Δx/Δy" };
  expect(sourceDisagreement("Eğim formülü nedir?", [left, right])).toMatchObject({
    first: { value: "Δy/Δx" }, second: { value: "Δx/Δy" },
  });
  for (const content of ["Eğim: Δy/Δx", "Eğim: Δz/Δx", "Ters fonksiyonun eğimi: Δx/Δy"]) {
    expect(sourceDisagreement("Eğim formülü nedir?", [left, { ...right, content }])).toBeNull();
  }
});

it("K087 · dışlanan hacim, farklı deney veya aynı notta birden çok ölçüm sahte çelişki oluşturmaz", () => {
  const left = { ...a, content: "Çözelti hacmi: 250 mL. Deney sıcaklığı: 23 °C." };
  const right = { ...b, content: "Çözelti hacmi: 500 mL. Deney sıcaklığı: 23 °C." };
  expect(sourceDisagreement("Çözelti hacmi değil, deney sıcaklığı kaç?", [left, right])).toBeNull();
  const question = "Çözelti hacmi kaç?";
  for (const [first, second] of [["Deney A", "Deney B"], ["1. deney", "2. deney"], ["A deneyi", "B deneyi"]]) {
    expect(sourceDisagreement(question, [{ ...left, content: first + "\n" + left.content },
      { ...right, content: second + "\n" + right.content }])).toBeNull();
  }
  expect(sourceDisagreement(question, [left, right, { ...left, pageNumber: 9, content: right.content }])).toBeNull();
});

it("K087 · yalnız kaynak kipinde dış formül getirmez, eksenleri belirsiz ifadeden kural çıkarmaz", async () => {
  const { compareSourceFacts } = await import("@/lib/ai/source-disagreement");
  const question = "Eğim formülünü güvenilir kaynakla karşılaştır.";
  const pages = [{ ...a, content: "Eğim = Δx/Δy" }];
  expect(compareSourceFacts(question, pages, false)).toBeNull();
  expect(compareSourceFacts("Ters fonksiyonun eğimi için ek kaynak", pages, true)).toBeNull();
  for (const request of ["Sadece notuma göre eğim formülünü kontrol et", "Eğim formülünü ek kaynak kullanmadan kontrol et", "Eğim için dış kaynak istemiyorum, kontrol et"]) {
    expect(compareSourceFacts(request, pages, true)).toBeNull();
  }
  expect(compareSourceFacts(question, pages, true)).toMatchObject({ kind: "supplement" });
});

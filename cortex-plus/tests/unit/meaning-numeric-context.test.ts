import { expect, it } from "vitest";
import { parseMeaning } from "@/lib/learning/answer-meaning";
import { explainEvidence } from "@/lib/learning/response-evidence";
import { numericContextApproval, provesNumericPair } from "@/lib/learning/meaning-numeric-context";

const map = {
  question: "Bir harita 1:100.000 ölçekli. Haritadaki 2 cm gerçekte kaç kilometredir ve gerçek 5 km haritada kaç santimetredir?",
  criteria: ["2 cm gerçekte 2 km", "5 km haritada 5 cm"],
  source: "Bu ölçekte her santimetre bir kilometreyi temsil eder.",
};
const group = {
  question: "İki grubun ortalama puanı ayrı ayrı 60. Birinci grupta 10, ikincide 30 kişi var. Birlikte kaç kişi olurlar ve birleşik ortalama nedir?",
  criteria: ["Toplam 40 kişi", "Birleşik ortalama 60 puan"],
  source: "Toplam puan 2400’dür. 40 kişiye bölünce kişi başına 60 puan düşer.",
};
const first = "İlki iki kilometreye karşılık gelir";
const second = "ikinci uzaklığı beş santim çizerim.";
const count = "Kırk kişilik bir grup olur";
const mean = "ortalama yine altmış.";

// Deliberately let the reader approve both answers. The local guards still bind each value.
function evaluate(item: typeof map, quotes: string[], student = quotes.join(", ")) {
  return parseMeaning({ ...item, student }, { clean: true, items: quotes.map((studentQuote, i) => ({
    relation: "same", referenceQuote: item.criteria[i], studentQuote,
  })) });
}

it("iki dönüşümde sorunun sırası ile birimini korur", () => {
  const text = first + ", " + second;
  expect(evaluate(map, [first, second], text)?.correct).toBe(true);
  expect(explainEvidence(text, map.criteria, map.question, map.source).kind).toBe("correct");
  expect(provesNumericPair(text, [...map.criteria].reverse(), map.question)).toBe(true);
  expect(provesNumericPair(first, map.criteria, map.question)).toBe(false);
  expect(numericContextApproval("İlk uzaklık iki kilometredir", map.criteria[0], map.question, "İlk uzaklık iki kilometredir.")).toBe(true);
});

it("başka ölçek ve ters sırada söylenen yanıt", () => {
  const item = {
    ...map, question: "1:50.000 ölçekte 4 km haritada kaç santimetredir ve 6 cm gerçekte kaç kilometredir?",
    criteria: ["6 cm gerçekte 3 km", "4 km haritada 8 cm"],
  };
  const text = "İkincisi üç kilometre, birincisi 8 cm.";
  expect(evaluate(item, ["İkincisi üç kilometre", "birincisi 8 cm."], text)?.correct).toBe(true);
  expect(provesNumericPair(text, item.criteria, item.question)).toBe(true);
  expect(evaluate({ ...item, question: item.question.replace("50.000", "80.000") }, ["İkincisi üç kilometre", "birincisi 8 cm."])).toBeNull();
});

it.each([
  [first, "ikinci uzaklığı beş metre çizerim."],
  [first, "ikinci uzaklığı beş CM çizerim."],
  [first, "ikinci uzaklığı altı santim çizerim."],
  ["İlki iki kilometre değil", second],
  ["İlki eksi iki kilometre", second],
  ["İlki iki", second],
  ["İkincisi iki kilometre", "ilki beş santim"],
  ["İlki iki kilometre çizerim", second],
])("ölçekte hatalı sonuç, yön veya birim puanlanmaz · %s / %s", (a, b) => {
  expect(evaluate(map, [a, b])).toBeNull();
  expect(provesNumericPair(a + ", " + b, map.criteria, map.question)).toBe(false);
});

it("kişi sayısı ve puan ayrı okunur, bir grup ikinci bir sayı değildir", () => {
  const text = count + " ve " + mean;
  expect(evaluate(group, [count, mean], text)?.correct).toBe(true);
  expect(explainEvidence(text, group.criteria, group.question, group.source).kind).toBe("correct");
  expect(provesNumericPair("Ortalama 60 puan ve toplam kırk kişi eder.", group.criteria, group.question)).toBe(true);
  expect(provesNumericPair("Toplam elli beş kişi ve birleşik ortalama yetmiş iki puan", ["Toplam 55 kişi", "Birleşik ortalama 72 puan"],
    "Toplam kaç kişi olur ve ortalama puan nedir?")).toBe(true);
});

it.each([
  [count, "ortalama yüz yirmi."], ["Altmış kişilik bir grup olur", "ortalama kırk"],
  ["Kırk puan", "ortalama altmış kişi"], ["Kırk kişilik iki grup olur", mean],
  ["Kırk kişilik bir grup olmaz", mean], [count, "ortalama 60 kg"],
  [count, "ortalama 60 veya 120"], ["Kırk bir kişilik bir grup olur", mean],
])("kişiyi, birimi ve ortalamayı karıştırmaz · %s / %s", (a, b) => {
  expect(evaluate(group, [a, b])).toBeNull();
  expect(provesNumericPair(a + " ve " + b, group.criteria, group.question)).toBe(false);
});

it("kanıtı kırparak ek hatayı saklayamaz", () => {
  expect(evaluate(group, [count, mean], count + " ve " + mean + " Yanlış.")).toBeNull();
  expect(evaluate(map, [first, second], first + " değil, " + second)).toBeNull();
  expect(numericContextApproval("Sayı 4", "Sonuç 4", "Kaç tane?", "Sayı 4") === undefined).toBe(true);
});

it("iki farklı ölçek veya yinelenen hedefte ikinci bir sonuç varsayılmaz", () => {
  const two = { ...map, question: "1:50.000 ve " + map.question };
  expect(evaluate(two, [first, second])).toBeNull();
  const repeated = { ...group, criteria: ["Toplam 40 kişi", "Toplam 40 kişi."] };
  expect(evaluate(repeated, [count, "Toplam kırk kişi"])).toBeNull();
  expect(provesNumericPair(count + " ve toplam kırk kişi", repeated.criteria, group.question)).toBe(false);
  expect(provesNumericPair("Genel ortalama altmış ve ortalama 60 puan.", ["Genel ortalama 60 puan", "Yeni ortalama 60 puan"], group.question)).toBe(false);
});

it("birime ek gelince megametreyi milimetre olarak kabul etmez", () => {
  const item = {
    question: "1:2 ölçekte 1 mm gerçekte kaç milimetredir ve 8 mm planda kaç milimetredir?",
    criteria: ["1 mm gerçekte 2 mm", "8 mm planda 4 mm"],
    source: "Plandaki bir milimetre gerçekte iki milimetredir.",
  };
  const end = "ikinci uzaklığı dört milimetre çizerim.";
  const correct = "İlki iki mmye karşılık gelir";
  expect(provesNumericPair(correct + ", " + end, item.criteria, item.question)).toBe(true);
  for (const claim of ["İlki iki Mmye karşılık gelir", "İlki 2 Mmdir", "İlki 2 MMdir"]) {
    expect(provesNumericPair(claim + ", " + end, item.criteria, item.question)).toBe(false);
    expect(evaluate(item, [claim, end])?.correct).not.toBe(true);
  }
});

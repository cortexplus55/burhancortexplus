import { expect, it } from "vitest";
import { parseMeaning } from "@/lib/learning/answer-meaning";
import { numericContextApproval, provesNumericPair } from "@/lib/learning/meaning-numeric-context";

const time = {
  question: "Hız değişince bir turun süresi ve yarışın toplam süresi ne olur?",
  criteria: ["Bir turun süresi 2 dakikadan 0,5 dakikaya iner.", "Toplam süre dörtte bire iner."],
  source: "Tur sayısı sabittir.",
};
const geometry = {
  question: "Bir dörtgende bir açı 120 derece. Türü ve kalan üç açının toplamı nedir?",
  criteria: ["Bu açı geniştir.", "Kalan üç açının toplamı 240 derecedir."],
  source: "Dörtgenin iç açıları toplamı 360 derecedir.",
};
const turn = "Her tur artık iki dakika yerine yarım dakika sürer";
const race = "toplam süre dörtte bire iner.";
const angle = "Dik açıdan büyük, yani geniş bir açı.";
const sum = "Üç köşeye toplam iki yüz kırk derece düşer.";

// Even an overconfident reader needs two complete, compatible claims.
function evaluate(item: typeof time, quotes: string[], student = quotes.join(" ")) {
  return parseMeaning({ ...item, student }, { clean: true, items: quotes.map((studentQuote, i) => ({
    relation: "same", studentQuote, referenceQuote: item.criteria[i],
  })) });
}

it("eski süreyi, yeni süreyi ve ikisinin birimini aynı özneye bağlar", () => {
  const text = turn + ", " + race;
  expect(evaluate(time, [turn, race], text)?.correct).toBe(true);
  expect(provesNumericPair(text, time.criteria, time.question)).toBe(false);
  const longer = "Her döngü şimdi yarım saniye yerine 1,25 saniye sürüyor.";
  expect(numericContextApproval(longer, "Bir döngünün süresi 0.5 saniyeden 1,25 saniyeye çıkar.",
    "Bir döngünün süresi nasıl değişir?", longer)).toBe(true);
});

it.each([
  "Her tur yarım dakika yerine iki dakika sürer",
  "Her tur üç dakika yerine yarım dakika sürer",
  "Her tur iki dakika yerine bir dakika sürer",
  "Her tur iki saniye yerine yarım dakika sürer",
  "Her tur iki dakika yerine yarım saat sürer",
  "Her tur iki dakika yerine eksi yarım dakika sürer",
  "Her yarış iki dakika yerine yarım dakika sürer",
  "Her tur iki dakika yerine yarım dakika sürmez",
  "Her tur iki dakika yerine yarım dakika daha sürer",
])("değiştirilmiş süreyi onaylamaz · %s", claim => {
  expect(evaluate(time, [claim, race], claim + ", " + race)).toBeNull();
});

it("sorudaki özneyi, yönü ve tam alıntıyı korur", () => {
  const text = turn + ", " + race;
  const key = time.criteria[0];
  expect(numericContextApproval(turn, key, time.question.replace("turun", "etabın"), text)).toBe(false);
  expect(numericContextApproval(turn, key, time.question.replace("bir", "hiçbir"), text)).toBe(false);
  expect(numericContextApproval(turn, key.replace("iner", "çıkar"), time.question, text)).toBe(false);
  expect(numericContextApproval(turn, key, time.question, turn + ". Her tur üç dakika sürer.")).toBe(false);
  expect(evaluate(time, [turn, race], turn + " demek yanlış, " + race)).toBeNull();
  expect(evaluate(time, [turn, race], text + " Yanlış.")).toBeNull();
});

it("yazıyla verilen köşe sayısını, dereceyi ve toplamı birlikte okur", () => {
  expect(evaluate(geometry, [angle, sum])?.correct).toBe(true);
  expect(evaluate(geometry, [angle, "Kalan 3 açıya toplamda 240 derece düşüyor."])?.correct).toBe(true);
  expect(evaluate({ ...geometry, question: geometry.question.replace("üç", "iki") }, [angle, sum])).toBeNull();
  expect(evaluate(geometry, [angle, sum], angle + " Bu yanlış. " + sum)).toBeNull();
  expect(evaluate(geometry, [angle, sum], "Toplam 90 derece, " + angle + " " + sum)).toBeNull();
});

it.each([
  "İki köşeye toplam 240 derece düşer.",
  "Üç köşeye toplam iki yüz otuz derece düşer.",
  "Üç köşeye toplam 240 radyan düşer.",
  "Üç köşeye toplam 240 derece Fahrenheit düşer.",
  "Üç köşeye ayrı ayrı 240 derece düşer.",
  "Üç köşeye toplam 240 derece düşmez.",
  "Üç köşeye toplam eksi 240 derece düşer.",
])("köşe sayısı, nicelik, birim veya anlam değişirse onaylamaz · %s", claim => {
  expect(evaluate(geometry, [angle, claim])).toBeNull();
});

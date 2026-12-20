import { expect, it } from "vitest";
import { parseMeaning, type MeaningInput } from "@/lib/learning/answer-meaning";

const prompt = "İki özelliği kendi sözlerinle açıkla.";
const criteria = ["Cam ışığı geçirir", "Bakır elektrik iletir"];
const evaluate = (student: string, claims: string[], relation = "same") => {
  const input: MeaningInput = { question: prompt, criteria, source: criteria.join(". "), student };
  return parseMeaning(input, { clean: true, items: claims.map((studentQuote, index) => ({
    relation, studentQuote, referenceQuote: criteria[index],
  })) });
};

it.each(["same", "opposite"])("tek bir cümle kopyalanarak iki ölçüt puanlanamaz · %s", relation => {
  const answer = "Işık camdan geçebilir.";
  expect(evaluate(answer, [answer, answer], relation)).toBeNull();
  expect(evaluate(answer, [answer.slice(0, -1), answer], relation)).toBeNull();
  expect(evaluate("Isı yayılır. Isı  yayılır.", ["Isı yayılır.", "Isı  yayılır."], relation)).toBeNull();
});

it("iki ayrı kanıtı ters sırada da tanır, kendi anahtarını yanlış sayamaz", () => {
  const first = "Işık camdan geçebilir";
  const second = "Bakırdan elektrik akımı geçer";
  expect(evaluate(second + ". " + first + ".", [first, second])?.correct).toBe(true);
  expect(evaluate(criteria.join(". "), criteria, "opposite")).toBeNull();
});

it.each([
  ["Uzunluk beş metredir.", "Uzunluk 5 m", "Uzunluk altı metre"],
  ["Hacim 12 mililitredir.", "12 mL", "Hacim 12 L"],
  ["Direnç 15 ohm.", "Direnç 15 Ω", "Direnç 15 W"],
  ["Enerji 80 joule.", "Enerji seksen joule", "Enerji 80 kelvin"],
])("okuyucu aynı dese de yazıyla verilen ölçü bağlayıcıdır · %s", (criterion, yes, no) => {
  function decide(student: string) {
    return parseMeaning({ question: prompt, criteria: [criterion], source: criterion, student }, {
      clean: true, items: [{ relation: "same", studentQuote: student, referenceQuote: criterion }],
    });
  }
  expect(decide(yes)?.correct).toBe(true);
  expect(decide(no)).toBeNull();
});

it("tek kanıtın bir alt bölümünü de bağımsız iddia saymaz", () => {
  const answer = "Temiz bir cam ışığı geçirir.";
  expect(evaluate(answer, [answer, "cam ışığı geçirir"])).toBeNull();
});

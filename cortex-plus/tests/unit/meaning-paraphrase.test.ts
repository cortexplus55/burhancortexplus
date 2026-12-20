import { describe, expect, it } from "vitest";
import { gradeSectionCheck } from "@/lib/learning/lesson-play";
import { provesDerivation } from "@/lib/learning/meaning-guard";
import { parseMeaning, type MeaningInput } from "@/lib/learning/answer-meaning";

// Test a plausible but fallible reader. Even "same" and exact quotations cannot
// authorize a changed unit, an impossible counterexample or a reversed argument.
function read(input: MeaningInput, quotes: string[], references?: string[]) {
  return parseMeaning(input, { clean: true, items: quotes.map((studentQuote, i) => ({
    relation: "same", studentQuote, referenceQuote: references?.[i] ?? input.criteria[i],
  })) });
}

const compare = (divisor: number, number: number, ending = "bulamazsın", studentDivisor = divisor) => {
  const first = studentDivisor + "'ün katları arasında tek sayı " + ending;
  const second = "Mesela " + number + " çift ama " + studentDivisor + "'e bölünce kalan var";
  return read({
    question: "Çiftlik tek başına yeterli mi? Karşı örnekle açıkla.",
    criteria: [divisor + "'e tam bölünebilen her tam sayının çift olması gerektiğini ifade eder.",
      "Çift olmanın yetmediğini " + divisor + "'e tam bölünmeyen çift bir sayı göstererek açıklar."],
    source: "Bir önermeyi çürütmek için tek karşı örnek yeter.",
    student: second + ". Demek ki çiftlik tek başına yetmiyor, yine de " + first + ".",
  }, [first, second]);
};

const budget = (s: string) => read({
  question: "Bir defter 20 liradan 25 liraya çıkıyor. 100 lira ile önce ve sonra kaç defter alırsın?",
  source: "Aynı parayla daha az defter alınır.",
  criteria: ["100 liranın önce 5, sonra 4 defter aldığını belirterek satın alma gücünün azaldığını gösterir."],
  student: s,
}, [s.split(",")[0]]);

const statement = "Eskiden beş tane alabiliyordum. Şimdi aynı yüzlük ancak dördüne yetiyor, bir defter kaybettim.";
const exercise = (first: string, second: string, quote?: string, fromKey = false) => read({
  question: "What do the two calls do?",
  criteria: ["The print-only call displays 7 and leaves the variable holding None.", "The return-only call stores 7 without displaying it."],
  source: "The first call displays 7 and the variable receives None. The second call gives the variable 7 without displaying anything.",
  student: second + ". " + first + ".",
}, [first, quote ?? second], fromKey ? undefined : ["displays 7", "gives the variable 7 without displaying anything"]);
const visible = "With the first, I see a 7 on screen but get None in the variable";
const silent = "The second one quietly puts 7 in the variable";

describe("Paraphrases, deductions and counterexamples", () => {
  it("verifies parity, divisor and remainder for new examples", () => {
    expect(compare(4, 10)?.correct).toBe(true);
    expect(compare(8, 18)?.correct).toBe(true);
    expect(compare(4, 12)).toBeNull();
    expect(compare(4, 9)).toBeNull();
    expect(compare(4, 10, "bulabilirsin")).toBeNull();
    expect(compare(4, 10, "bulamazsın", 6)).toBeNull();
    expect(compare(3, 10)).toBeNull();
  });
  it("binds the existing amount and verifies the signed change", () => {
    expect(budget(statement)?.correct).toBe(true);
    for (const changed of [
      statement.replace("yüzlük", "ellilik"), statement.replace("dördüne", "üçüne"),
      statement.replace("beş tane", "dört tane").replace("dördüne", "beşine"),
      statement.replace("bir defter", "iki defter"), statement.replace("kaybettim", "kazandım"),
      statement.replace("yüzlük", "yüz kg"), statement.replace("bir defter", "bir kitap"),
    ]) expect(budget(changed)).toBeNull();
  });
  it("binds actions to the source roles, including an implicit absence", () => {
    expect(exercise(visible, silent)?.correct).toBe(true);
    expect(exercise(visible, silent, silent + ".")?.correct).toBe(true);
    expect(exercise(visible, silent + " and displays 7", silent + " and displays 7.")).toBeNull();
    expect(exercise(visible, silent.replace("quietly", "silently"))?.correct).toBe(true);
    expect(exercise(visible, silent.replace("quietly", "quietly displays 7 and"))).toBeNull();
    expect(exercise(visible.replace("first", "second"), silent.replace("second", "first"))).toBeNull();
    expect(exercise(visible, silent, undefined, true)?.correct).toBe(true);
    expect(exercise(visible.replace("first", "second"), silent.replace("second", "first"), undefined, true)).toBeNull();
    expect(exercise(visible, silent.replace("7", "7.5"), "quietly puts 7")).toBeNull();
    expect(exercise(visible, silent.replace("7", "17"))).toBeNull();
    expect(exercise(visible, silent.replace("7", "17"), "7 in the variable")).toBeNull();
  });
  it("does not extract evidence from part of a number or a word", () => {
    const input = { question: "What was measured?", source: "A value in metres", criteria: ["Length 7 m"], student: "17 metres" };
    expect(read(input, ["7 metres"])).toBeNull();
    expect(read({ ...input, student: "Unchanged" }, ["changed"])).toBeNull();
  });
  it("protects time order when two places share the same event", () => {
    const evaluate = (student: string) => read({
      question: "Hangi şehirde daha erken?", criteria: ["Van'da yerel öğle Bursa'dan önce olur."],
      source: "Doğudaki şehirde öğle daha önce yaşanır.", student,
    }, [student]);
    expect(evaluate("Van'da Güneş tepedeyken Bursa'da henüz öğle olmamıştır.")?.correct).toBe(true);
    expect(evaluate("Van'da Güneş tepedeyken Bursa'da öğle çoktan geçmiştir.")).toBeNull();
    expect(evaluate("Bursa'da Güneş tepedeyken Van'da henüz öğle olmamıştır.")).toBeNull();
  });
  it("accepts permission without an item but not a prohibition", () => {
    const meaning = (student: string) => read({ question: "Is a notebook required?", source: "A notebook is optional.",
      criteria: ["Bringing a notebook is optional."], student }, [student]);
    expect(meaning("You may come without a notebook.")?.correct).toBe(true);
    expect(meaning("You cannot come without a notebook.")).toBeNull();
  });
});

describe("Independent local arithmetic before the model", () => {
  it("checks the entire counterexample, not just the divisor", () => {
    const prompt = "Bir sayının 4'e tam bölünmesi için çift olması gerekli mi, yeterli mi? Bir karşı örnekle açıkla.";
    const points = ["4'e tam bölünebilen her tam sayının çift olması gerektiğini ifade eder.",
      "Çift olmanın yetmediğini 4'e tam bölünmeyen çift bir sayı göstererek açıklar."];
    const text = "Mesela 10 çift ama 4'e bölünce kalan var. Demek ki çiftlik tek başına yetmiyor, yine de 4'ün katları arasında tek sayı bulamazsın.";
    const verify = (value: string) => provesDerivation(value, points, prompt);
    expect(verify(text)).toBe(true);
    expect(gradeSectionCheck({
      type: "explain", prompt, expectedPoints: points, explanation: "Tek bir karşı örnek yeter.",
    }, { text }).message).toBe("Tüm noktaları açıkladın (2/2).");
    expect(verify("Örneğin 26 çift fakat 4'e tam bölünmez. 4'ün katları arasında tek sayı yoktur.")).toBe(true);
    for (let n = 1; n <= 100; n++) expect(verify(text.replace("10", String(n)))).toBe(n % 2 === 0 && n % 4 !== 0);
    for (const altered of [text.replace("yetmiyor", "yetiyor"), text.replace("bulamazsın", "bulabilirsin"),
      text.replace("4'e", "6'ya"), text.replace("çift", "tek"), text + " Aslında her sayı dörde bölünür."]) {
      expect(verify(altered)).toBe(false);
    }
  });

  it("gives natural feedback for a single criterion", () => {
    const result = gradeSectionCheck({
      type: "explain", prompt: "Bir defter 20 liradan 25 liraya çıkıyor. 100 lira ile önce ve sonra kaç defter alırsın?",
      expectedPoints: ["100 liranın önce 5, sonra 4 defter aldığını belirterek satın alma gücünün azaldığını gösterir."],
      explanation: "Aynı parayla daha az defter alınır.",
    }, { text: statement });
    expect(result.correct).toBe(true);
    expect(result.message).toBe("Ana fikri doğru açıkladın.");
  });

  it("checks the unchanged budget, both prices, counts, object and difference", () => {
    const test = (s: string, obj: string, old: number, next: number, before: number, after: number) =>
      provesDerivation(s, [`100 liranın önce ${before}, sonra ${after} ${obj} aldığını belirterek satın alma gücünün azaldığını gösterir.`],
        `Bir ${obj} fiyatı ${old} liradan ${next} liraya çıkıyor. Cebindeki 100 liranın satın alma gücü nasıl değişir? Önce ve sonra kaç ${obj} alırsın?`);
    const verify = (text: string) => test(text, "defter", 20, 25, 5, 4);
    expect(verify(statement)).toBe(true);
    expect(test("Başta on adet alıyordum, artık aynı yüzlük beşine yeter. Beş kalem kaybettim.", "kalem", 10, 20, 10, 5)).toBe(true);
    for (const reply of [statement.replace("dördüne", "beşine"), statement.replace("bir defter", "iki defter"),
      statement.replace("bir defter", "bir kitap"), statement.replace("yüzlük", "ellilik"),
      statement.replace("kaybettim", "kazandım"), statement + " Ama fiyat hiç değişmedi."]) {
      expect(verify(reply)).toBe(false);
    }
    expect(test(statement, "defter", 20, 40, 5, 4)).toBe(false);
    expect(provesDerivation(statement,
      ["100 liranın önce 5, sonra 4 defter aldığını belirterek satın alma gücünün azaldığını gösterir. Yüzde kaç azaldığını da hesaplar."],
      "Bir defter 20 liradan 25 liraya çıkıyor. 100 lira ile önce ve sonra kaç defter alırsın?")).toBe(false);
  });
});

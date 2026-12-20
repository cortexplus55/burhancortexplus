import { expect, it } from "vitest";
import { gradeSectionCheck } from "@/lib/learning/lesson-play";
import { parseMeaning } from "@/lib/learning/answer-meaning";

const check = {
  type: "explain" as const,
  prompt: "Bir çiçeğin papatya olduğu veya olmadığı kesin mi?",
  expectedPoints: ["Papatya olduğu kesin değildir.", "Papatya olmadığı da kesin değildir."],
  explanation: "Bir çiçek papatya olabilir. Papatya dışındaki bir tür de olabilir.",
};
const claim = "Papatya da olabilir, başka bir çiçek de. İki yönde de kesin karar veremem.";

it("mantık sorusundaki iki yönlü belirsizliği günlük tereddütten ayırır", () => {
  expect(gradeSectionCheck(check, { text: claim })).toMatchObject({ correct: true, pointMatches: [true, true] });
  for (const text of [
    "Papatya da olabilir.", "Galiba " + claim, claim + " Ama kesinlikle papatya.",
    claim.replace("Papatya", "Menekşe"), claim.replace("çiçek", "ağaç"), claim.replace("veremem", "verebilirim"),
  ]) {
    expect(gradeSectionCheck(check, { text })).toMatchObject({ unmeasured: true });
  }
  expect(gradeSectionCheck({ ...check, expectedPoints: ["Papatya olduğu kesindir."] }, { text: claim }).unmeasured).toBe(true);
});

it("paylaştırma bağlamında düşer sözünü azalma saymaz, ters yönü ve yanlış birimi reddeder", () => {
  function grade(student: string, key: string) {
    return parseMeaning({
      student, question: "Sınıf başına öğrenci sayısı nasıl değişir?", criteria: [key], source: key,
    }, { clean: true, items: [{ relation: "same", studentQuote: student, referenceQuote: key }] });
  }
  const more = "Öğrenci sayısı artar.";
  const less = "Öğrenci sayısı azalır.";
  const reply = "Her sınıfa daha fazla öğrenci düşer.";
  expect(grade(reply, more)?.correct).toBe(true);
  expect(grade(reply, less)).toBeNull();
  expect(grade(reply.replace("fazla", "az"), more)).toBeNull();
  expect(grade(reply.replace("sınıfa", "okula"), more)).toBeNull();
  expect(grade("Öğrenci sayısı düşer.", more)).toBeNull();
});

it.each([
  ["Haritada ölçek değişince ne olur?", "Gerçek uzaklık sabit kalır.", "Arazi üzerindeki mesafe değişmez.", "Haritadaki mesafe değişmez."],
  ["Bekleme ve veri boyutu nasıl değişir?", "Belge boyutu değişmez.", "Belgenin boyutu aynı.", "Resmin boyutu aynı."],
  ["Sınıf verileri nasıl değişir?", "Not açıklığı değişmez.", "En büyük ve en küçük not arasındaki fark korunur.", "En büyük ve en küçük hız arasındaki fark korunur."],
])("tek ölçütte durur ve ikinci bir iddiayı kendiliğinden tamamlamaz · %s", (prompt, point, text, other) => {
  const task = { ...check, prompt, expectedPoints: [point, "Süre azalır."] };
  expect(gradeSectionCheck(task, { text })).toMatchObject({ unmeasured: true, clarification: "partial" });
  for (const ambiguous of [other, text + " Hayır, tersiydi."]) {
    const result = gradeSectionCheck(task, { text: ambiguous });
    expect(result.clarification).not.toBe("partial");
    expect(result.correct).toBe(false);
  }
});

it("tek yönü açıklayan öğrenciye tam puan vermez", () => {
  expect(gradeSectionCheck(check, { text: "Papatya olduğuna emin olamam." }))
    .toMatchObject({ unmeasured: true, clarification: "partial" });
});

import { expect, it } from "vitest";
import { parseGuestGoal } from "@/lib/platform/guest-goal";
import { previewLesson, readGuest } from "@/lib/platform/guest-lesson";
import { parseSampleStatus, samplePlan, samplePrompt, sampleSetup } from "@/lib/platform/guest-plan-transfer";

it("K005 · var olan ders değişmez, üretilen iki konu her seçenekte tek doğru cevabı ve aynı tahtayı korur", () => {
  expect(previewLesson("math", 0)).toBe(previewLesson("math", 255));
  for (const id of ["ratio","fraction"] as const) {
    const examples = new Set<string>();
    for (let seed = 0; seed < 256; seed++) {
      const lesson = previewLesson(id, seed);
      expect(previewLesson(id, seed)).toEqual(lesson);
      const [total, groups, part] = lesson.notes[id === "ratio" ? 1 : 0].split(/ ÷ | = /).map(Number);
      expect(total / groups).toBe(part);
      expect(new Set(lesson.options).size).toBe(3);
      expect(lesson.options[lesson.answer]).toBe(String(part * 3));
      expect(lesson.hint).toContain(String(part));
      expect(lesson.explanation).toContain("= " + part * 3);
      examples.add(lesson.lines[1]);
    }
    expect(examples.size).toBe(24);
  }
});

it.each([
  ["YKS için matematikte doğru orantı", "ratio", "Doğru orantı"],
  ["Sınavım yok, kesirleri öğrenmek istiyorum", "fraction", "Bir çokluğun kesrini bulma"],
  ["8. sınıf oran ve orantı yazılısı", "ratio", "Doğru orantı"],
])("K005 · %s, plana yalnız tanımlı konu geçer", (text, id, topic) => {
  const parsed = parseGuestGoal(text);
  expect(parsed?.sample).toBe(id);
  const draft = readGuest(JSON.stringify({...parsed, at:1, raw:text}),2);
  expect(draft).toEqual(parsed);
  const plan = samplePlan(draft!);
  expect(plan.tasks[0]).toBe(topic);
  expect(parseSampleStatus(plan.status)).toEqual(draft);
  if (draft?.goal === "genel") expect(samplePrompt(plan.status)).toContain(topic);
  else {
    expect(samplePrompt(plan.status)).toBe("");
    expect(sampleSetup(plan.status,"hazir")?.subject).toBe("Matematik");
  }
  expect(JSON.stringify(plan)).not.toContain(text);
});

it("K005 · çelişkili, kapsam dışı veya uygun olmayan bir hedef yeni örnek açmaz", () => {
  for (const input of ["YKS kesir ve doğru orantı", "YKS kesirler değil", "YKS kesirlerde toplama",
    "YKS ters orantı", "YKS fizik ve doğru orantı", "YDS kesirler"]) {
    expect(parseGuestGoal(input)?.sample).toBeUndefined();
  }
  for (const sample of ["fraction","ratio","arbitrary"]) {
    expect(readGuest(JSON.stringify({goal:"akad", detail:"yds", sample, at:1}),2)).toBeNull();
  }
});

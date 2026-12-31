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

it("matrisin rankı · tekil değerlerden yerel üretim, tanımsız konudan rastgele derse geçiş yok", () => {
  const target = parseGuestGoal("Sınavım yok, matematikte matrisin rankını öğrenmek istiyorum");
  expect(target).toEqual({goal:"genel",detail:"",sample:"rank"});
  for (const phrase of [
    "Sınavım yok, matematikte türevi anlat", "YKS matematikte integral",
    "YKS fizik değil", "YKS matematik ve fizik", "Sınavım yok, İngilizce gelecek zaman ve geçmiş zaman", "Sınavım yok, İngilizce şimdiki zaman",
    "Sınavım yok, kesirlerde bölme", "Sınavım yok, ters orantı", "YKS matrisin rankı",
  ]) expect(parseGuestGoal(phrase)?.sample).toBeUndefined();
  expect(parseSampleStatus("sample-v1:yks:yks:rank")).toBeNull();
  expect(samplePrompt("sample-v1:genel::rank")).toContain("Matrisin rankı");
  const answers = new Set<number>();
  for (let seed = 0; seed < 256; seed++) {
    const example = previewLesson("rank", seed);
    const sequence = example.notes[2].split(" → ")[0].split(", ").map(Number);
    expect(example.lines[2]).toContain(sequence.join(", "));
    const count = sequence.filter(n => n > 0).length;
    expect(example.options[example.answer]).toBe(String(count));
    expect(example.explanation).toContain("Rank " + count);
    expect(sequence.every((n, i) => n >= 0 && (!i || n <= sequence[i - 1]))).toBe(true);
    answers.add(count);
  }
  expect([...answers]).toEqual([1,2,3]);
});

it.each([["geçmiş","english","Geçmiş zaman","went"],["gelecek","future","Gelecek zaman","call"]])(
  "İngilizce %s zaman · tahta, plan ve ilk derste aynı sınavsız hedef", (tense, id, topic, answer) => {
    const input = "İngilizce " + tense + " zamanı öğrenmek istiyorum, sınavım yok";
    const draft = readGuest(JSON.stringify({...parseGuestGoal(input), at:1}),2)!;
    expect(draft).toEqual({goal:"genel", detail:"", sample:id});
    const lesson = previewLesson(draft.sample, 0);
    expect(lesson.options[lesson.answer]).toBe(answer);
    const plan = samplePlan(draft);
    expect(plan.tasks[0]).toBe(topic);
    expect(parseSampleStatus(plan.status)).toEqual(draft);
    expect(samplePrompt(plan.status)).toContain(topic);
    expect(samplePrompt(plan.status)).toContain("Sınavsız");
    expect(JSON.stringify(plan)).not.toContain(input);
  },
);

import { expect, it, vi } from "vitest";
import { fakeSupabase } from "./helpers/query-recorder";
import { gradeCheckAction } from "@/lib/learning/node/actions/grade-check";
import type { NodeContext } from "@/lib/learning/node/context";
import { freshRepairExample } from "@/lib/learning/lesson-repair";
import { sealLessonV3ForPlay } from "@/lib/learning/lesson-play-v3";
import { gradeLessonSectionCheck, scoreLessonFromAnswers } from "@/lib/learning/lesson-play";
import { lessonV3Schema, v3ToV2 } from "@/lib/learning/lesson-v3";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/learning/node/meaning", () => ({ meaningEnabled: () => false }));
vi.mock("@/lib/learning/local-practice/server", () => ({ localPracticeAction: vi.fn() }));

const source = { file: "not.pdf", page: 3 };
const group = { heading: "Sabit oran", concept: "Sabit oran", source };
const first = { prompt: "Bir kutuda 10 kalem varsa 3 kutuda kaç kalem vardır?",
  solution: "Kutuları yan yana koyarsan üç eş grupta toplam 30 kalem görürsün." };
const fresh = { ...source, concept: group.concept, prompt: "Dört kişilik çorbaya 6 bardak su gerekiyor. Sekiz kişiye ne kadar su gerekir?",
  solution: "Sekizi dörde bölünce ölçek iki olur. Su miktarı da iki katına çıkar, yani 12 bardak gerekir." };
const check = { type: "mcq", prompt: "Bir saatte 20 km yol alan bisikletli aynı hızla iki saatte kaç km gider?",
  options: ["40", "22"], answerIndex: 0, explanation: "Süre iki katına çıkarsa alınan yol da iki katına çıkar." };
const make = (repairExample: unknown) => lessonV3Schema.parse({ format: 3, title: "Oran", screens: [
  { ...group, blocks: [{ type: "example", example: first }] },
  { ...group, blocks: [{ type: "check", check: { ...check, repairExample } }] },
] });

it("K014 · gerçek notlandırma ucu yalnız ilk yanlışta geçerli örneği döndürür", async () => {
  async function grade(extra: unknown, pick: number, variant = "primary") {
    const { service, calls } = fakeSupabase(() => ({ data: { payload: { lesson: make(extra) } } }));
    const response = await gradeCheckAction({ service, kind: "lesson", userId: "u", nodeId: "n", prepId: "p",
      prep: { learning_preferences: {} },
      parsed: { data: { attemptId: "a", sectionIndex: 1, variant, checkAnswer: { pick } } },
    } as unknown as NodeContext);
    expect(response.status).toBe(200);
    expect(calls.map(c => c.op)).toEqual(["select"]);
    return response.json();
  }
  expect((await grade(fresh, 1)).repairExample).toEqual({ prompt: fresh.prompt, solution: fresh.solution });
  for (const data of [await grade(fresh, 0), await grade(fresh, 1, "retry"), await grade(undefined, 1),
    await grade({ ...fresh, page: 4 }, 1), await grade({ ...fresh, ...first }, 1)]) {
    expect(data).not.toHaveProperty("repairExample");
  }
});

it("K014 · önceden yazılan ikinci bağlam yalnız kaynakla eşleşen yanlışta açılır", () => {
  const lesson = make(fresh);
  const play = sealLessonV3ForPlay(lesson);
  expect(JSON.stringify(play)).not.toContain("çorbaya");
  const grade = gradeLessonSectionCheck(v3ToV2(lesson), 1, { pick: 1 }, "primary", "tr")!;
  expect(JSON.stringify(grade.retryCheck)).not.toContain("çorbaya");
  expect(freshRepairExample(lesson, 1, grade)).toEqual({ prompt: fresh.prompt, solution: fresh.solution });
  for (const verdict of [{ correct: true }, { correct: false, half: true }, { correct: false, unmeasured: true as const }]) {
    expect(freshRepairExample(lesson, 1, verdict)).toBeUndefined();
  }
  expect(scoreLessonFromAnswers(v3ToV2(lesson), { lessonAnswers: {} })).toEqual({ score: 0, total: 0, retried: 0 });
});

it("K014 · eski çözüm, sayı makyajı, kaynak değişimi veya tekrar sorusunun ipucu yeni örnek olamaz", () => {
  for (const change of [{ file: "diğer.pdf" }, { page: 2 }, { concept: "Ters oran" }, { solution: "" },
    { prompt: first.prompt }, { prompt: first.prompt.replace("10", "20") }, { prompt: check.prompt },
    { solution: first.solution.toLocaleUpperCase("tr") }, { solution: "Tekrar bakalım. " + first.solution },
    { solution: check.explanation }]) {
    expect(freshRepairExample(make({ ...fresh, ...change }), 1, { correct: false })).toBeUndefined();
  }
  expect(freshRepairExample(make(fresh), 1, { correct: false, retryCheck: { type: "numerical", prompt: fresh.prompt } })).toBeUndefined();
  expect(freshRepairExample(make(undefined), 1, { correct: false })).toBeUndefined();
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildLocalSessionPayload } from "@/lib/learning/exam-local-session";
import { generateNodePayload } from "@/lib/learning/node/generate";
import { scoreAttempt } from "@/lib/learning/node/score";
import { DEFAULT_MOOD } from "@/lib/learning/session-signals";
import { extractAnswerEvidence } from "@/lib/learning/learning-tracking";
import { loadPreviousItems } from "@/lib/learning/previous-items";
import { rewordPracticeQuestion } from "@/lib/learning/focused-practice";
import { fakeSupabase, type FakeResult } from "./helpers/query-recorder";

const fill = vi.hoisted(() => vi.fn());
vi.mock("@/lib/learning/prep-topic-fill", () => ({ fillTopicQuestions: fill }));

const topic = "Matematik";
const prep = { userId: "u", prepId: "p", prepTitle: topic, targetScore: 75, learningPreferences: null, kind: "final_check" as const };
const stems = [
  "Bir üçgenin kaç kenarı vardır?", "Yirmi elmayı beş kişiye paylaştırınca kaç elma düşer?",
  "Bir zarın en büyük değeri kaçtır?", "On altının pozitif karekökü nedir?", "İki çift çorabın toplamı kaç tek eder?",
  "Bir yıldaki mevsimlerin sayısı kaçtır?", "Sekiz litrelik şişenin yarısı kaç litredir?",
];
const checks = stems.map((prompt, i) => ({
  prompt, options: ["3", "4", "5", "6"], answerIndex: [0, 1, 3, 1, 1, 1, 1][i]!,
  explanation: "Çözüm için verilen nicelikleri kullan. " + prompt,
}));
const questions = checks.map(({ prompt, options, answerIndex, explanation }) => ({
  text: prompt, options, correct: [options[answerIndex]!], explanation, multi: false, topic,
}));
const previous = (n: number, format: number) => {
  const seen = checks.slice(0, n);
  const lesson = format === 3
    ? { format, screens: seen.map((check) => ({ blocks: [{ type: "check", check }] })) }
    : { sections: seen.map((check) => ({ check })) };
  return { data: [{ payload: { type: "lesson", lesson }, answers: { lessonAnswers: seen.map((q) => q.answerIndex) } }], count: 1 };
};
function service(history: FakeResult, pool = 5) {
  return fakeSupabase(({ table }) => {
    if (table === "exam_prep_topics") return { data: [{ id: "t", label: topic }] };
    if (table === "exam_prep_lessons") return { data: [{ topic_id: "t", content_json: {
      sections: checks.slice(0, pool).map((check) => ({ heading: topic, check })),
    } }] };
    if (table === "exam_prep_node_attempts") return history;
    return { data: [] };
  }).service as never;
}
const input = {
  ...prep, service: service(previous(5, 3)), teachingV2: true, sessionMeta: null,
  topicLabel: topic, difficulty: "orta", familiarity: "basics" as const, mood: DEFAULT_MOOD,
  sourceBlock: "", isPremium: false,
};
const unavailable = { type: "practice_empty", scoreMeasured: false, reason: "insufficient_coverage" };

describe("Son kontrolün bağımsızlığı", () => {
  beforeEach(() => fill.mockReset());

  it.each([2, 3])("V%i dersindeki beş kontrol yeniden yazımla veya havuz yedeğiyle dönmez", async (version) => {
    const plan = await buildLocalSessionPayload(service(previous(5, version)), prep);
    expect(plan).toMatchObject({ action: "serve", payload: unavailable });
    expect(fill).not.toHaveBeenCalled();
  });

  it("beşten az eski soruyu da üretime katmaz", async () => {
    expect(await buildLocalSessionPayload(service(previous(3, 3), 3), prep)).toMatchObject({ action: "serve", payload: unavailable });
  });

  it("yalnız görülmemiş olanları tohum yapar ve yeni sorularla beşe tamamlar", async () => {
    const plan = await buildLocalSessionPayload(service(previous(2, 3)), prep);
    if (plan.action !== "generate" || !plan.fill) throw new Error("eksik set bekleniyordu");
    expect(plan.fill.seed.map((q) => q.text)).toEqual(questions.slice(2, 5).map((q) => rewordPracticeQuestion(q).text));
    expect(plan.fill.previousStems).toEqual(expect.arrayContaining(stems.slice(0, 2)));
    const finalFill = { ...plan.fill, topics: plan.topics! };
    fill.mockResolvedValue({ ok: true, questions: questions.slice(5) });
    expect(await generateNodePayload({ ...input, finalFill })).toMatchObject({
      type: "quiz", freshFinal: true, questions: expect.arrayContaining(questions.slice(5).map((q) => expect.objectContaining({ text: q.text }))),
    });
    expect(fill).toHaveBeenCalledTimes(1);
    const { acceptSet } = fill.mock.calls[0]![1];
    expect(acceptSet([rewordPracticeQuestion(questions[0]!), questions[5]])).toBe(false);
    expect(acceptSet(questions.slice(5))).toBe(true);
  });

  it("görülmemiş beş soru varsa ek üretim yapmaz", async () => {
    expect(await buildLocalSessionPayload(service(previous(2, 2), 7), prep)).toMatchObject({
      action: "serve", payload: { type: "quiz", freshFinal: true, questions: { length: 5 } },
    });
    expect(fill).not.toHaveBeenCalled();
  });

  it.each([{ error: { message: "offline" } }, { data: [], count: null }, { data: [], count: 201 }])(
    "geçmiş okunamaz veya eksikse ölçmez (%j)", async (history) => {
      expect(await buildLocalSessionPayload(service(history), prep)).toMatchObject({
        action: "serve", payload: { ...unavailable, reason: "history_unavailable", locked: true },
      });
      expect(fill).not.toHaveBeenCalled();
    });

  it("istem sınırının ötesindeki eski kontrolü ve yeni örneği de denetler", async () => {
    const review = { prompt: stems[0] };
    const data = [{ payload: { type: "quiz", questions: Array.from({ length: 45 }, (_, i) => ({ text: "kök " + i })) } },
      { payload: { type: "lesson", lesson: { sections: [{ check: { prompt: stems[1], review } }] } } }];
    expect(await loadPreviousItems(service({ data, count: 2 }), prep)).toEqual(expect.arrayContaining(stems.slice(0, 2)));
  });

  it.each([
    { ok: false, status: 503, error: "offline" },
    { ok: true, questions: questions.slice(0, 5) },
    { ok: true, questions: [...questions.slice(1, 5), questions[1]] },
    { ok: true, questions: [...questions.slice(1, 5), { ...questions[5], correct: ["8"] }] },
  ])("üretim hatası, eski, yinelenen veya geçersiz kökte eski teste düşmez ($ok)", async (result) => {
    fill.mockResolvedValue(result);
    const finalFill = { topics: [topic], perTopic: 5, seed: [], previousStems: [stems[0]!] };
    expect(await generateNodePayload({ ...input, finalFill })).toMatchObject(unavailable);
    expect(fill).toHaveBeenCalledTimes(1);
  });

  it("geçmişsiz üretime izin vermez, eski veya tekrar açılan finalden kanıt yazmaz", async () => {
    expect(await generateNodePayload(input)).toMatchObject({ type: "practice_empty", reason: "history_unavailable" });
    expect(fill).not.toHaveBeenCalled();
    for (const flags of [{}, { freshFinal: true, reviewed: true }]) {
      const payload = { type: "quiz", questions, ...flags };
      const answers = { "0": ["3"] };
      expect(scoreAttempt(prep.kind, payload, answers, true)).toMatchObject({ total: 0 });
      expect(extractAnswerEvidence({ kind: prep.kind, payload, answers, isFirstAttempt: true })).toEqual([]);
    }
  });
});

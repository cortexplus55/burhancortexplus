import { examReviewDigest } from "@/lib/learning/mock-exam/independent-review";
import { describe, expect, it, vi } from "vitest";
import { presetPlan } from "@/lib/learning/mock-exam/blueprint";
import { insertMockExamQuestions, mockQuestionRows } from "@/lib/learning/mock-exam/create";
import { mockDraftHasAnswerKey } from "@/lib/learning/mock-exam/publication-key";
import type { MockExamQuestionDraft } from "@/lib/learning/mock-exam/types";

vi.mock("server-only", () => ({}));

function reviewed(draft: MockExamQuestionDraft): MockExamQuestionDraft {
  return { ...draft, examReview: examReviewDigest(draft, draft.correctAnswers[0]) };
}

const single = reviewed({
  type: "mcq", text: "Solow modelinde uzun dönem kişi başına büyümenin kaynağı hangisidir?",
  options: ["Teknolojik ilerleme", "Tasarruf oranının artması", "Nüfus artışı"],
  correctAnswers: ["Teknolojik ilerleme"], explanation: "Uzun dönemde kalıcı büyüme teknolojiye bağlıdır.",
  optionWhy: [], points: 4, topicId: "t", topicLabel: "Büyüme", difficulty: "medium",
  rubric: [], modelAnswer: "", source: { documentId: null, page: null, label: "Not" },
});

describe("yeni denemede her şıklı sorunun tek doğru cevabı var", () => {
  it("önceki özel planda sadece soru yerini dönüştürür, puan ve klasik soru korunur", () => {
    const slots = [{ type: "multi_mcq" as const, points: 7 }, { type: "open" as const, points: 12 }];
    const plan = presetPlan("real", { durationMinutes: 45, summary: "1 test + 1 klasik", slots }, false);
    expect(plan.slots).toEqual([{ type: "mcq", points: 7 }, { type: "open", points: 12 }]);
    expect(slots[0].type).toBe("multi_mcq");
    expect(mockDraftHasAnswerKey({ ...single, type: "open", options: [], correctAnswers: [], modelAnswer: "Teknolojik ilerleme." })).toBe(true);
  });

  it("geçersiz anahtar, çoklu tip veya çelişkili çeldiriciyle soru yazmaz", async () => {
    const invalid: MockExamQuestionDraft[] = [
      { ...single, type: "multi_mcq" },
      { ...single, correctAnswers: [single.options[0], single.options[2]] },
      { ...single, correctAnswers: [single.options[0], "Şıklar arasında yok"] },
      { ...single, options: [...single.options, "TEKNOLOJİK İLERLEME."] },
      { ...single, text: "Solow modeline ilişkin hangi ifadeler doğrudur?" },
      { ...single, text: "Doğru seçeneklerin tümünü işaretleyin." },
      { ...single, optionWhy: ["Doğru: Teknoloji etkiler.", "Yanlış.", "Doğru: Nüfus etkiler."] },
    ];
    for (const item of invalid) expect(mockDraftHasAnswerKey(reviewed(item)), JSON.stringify(item)).toBe(false);
    const service = { from: vi.fn() };
    const rows = mockQuestionRows("e", [single, ...invalid]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ question_type: "mcq", correct_answer: single.options[0], correct_answers: [single.options[0]] });
    expect(await insertMockExamQuestions(service as never, "e", [single, ...invalid])).toBe(false);
    expect(service.from).not.toHaveBeenCalled();
  });

  it("tek seçenekli önerme sorusunda birden fazla önermeye izin verir", () => {
    expect(mockDraftHasAnswerKey(reviewed({
      ...single, text: "Yukarıdaki önermelerden hangileri doğrudur?",
      options: ["Yalnız I", "I ve II", "Yalnız III"], correctAnswers: ["I ve II"],
    }))).toBe(true);
  });
});

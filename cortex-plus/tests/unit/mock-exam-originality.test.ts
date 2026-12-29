import { beforeEach, expect, it, vi } from "vitest";
import { assembleMockExamQuestions, persistMockExam } from "@/lib/learning/mock-exam/create";
import { examReviewDigest } from "@/lib/learning/mock-exam/independent-review";
import { originalForPlan, pastStemKey } from "@/lib/learning/mock-exam/source-originality";
import { detectPastQuestions } from "@/lib/learning/mock-exam/past-questions";
import type { MockExamBlueprint } from "@/lib/learning/mock-exam/types";

const write = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/learning/exam-quiz-generate", () => ({ generateExamQuiz: write }));
vi.mock("@/lib/learning/student-pedagogy", () => ({ studentOptionCount: async () => 4 }));
vi.mock("@/lib/learning/source-context", () => ({
  loadTopicSpanContext: async () => ({
    block: "[s. 2] Karede iç açılar eşittir. Eşkenar üçgenin bütün kenarları eşit uzunluktadır.",
    documentName: "Şekiller.pdf",
  }),
}));

const copied = "Bütün iç açıları ve kenarları eşit olan dörtgenin adı nedir?";
const fresh = "Eşkenar üçgenin kenar sayısından bir fazla kenara sahip hangi şeklin köşegenleri birbirini dik ortalar ve tüm açıları eşittir?";
const questions = detectPastQuestions([
  "1. " + copied, "2. Bir çemberin çevresini nasıl hesaplarsınız?",
  "3. Üçgende iç açılar toplamı kaç derecedir?", "4. Düzgün çokgenlerin kenar uzunlukları nasıldır?",
].join("\n"));
function reply(text: string) {
  const item = {
    text, options: ["Kare", "Üçgen", "Daire", "Altıgen"], correct: ["Kare"], multi: false,
    explanation: "Karenin dört eşit kenarı ve dört dik açısı vardır.",
    optionWhy: ["Dört eşit kenar ve dik açılar.", "Üç kenar.", "Köşe yok.", "Altı kenar."],
  };
  return { ok: true, questions: [{ ...item, examReview: examReviewDigest(item, "Kare") }] };
}
const topicId = "t", topicLabel = "Düzlem şekilleri";
const blueprint: MockExamBlueprint = {
  preset: "standard", questionCount: 1, durationMinutes: 15,
  slots: [{ type: "mcq", points: 4 }], formatSummary: null, fromSyllabus: false, allowNumeric: false,
  allocation: [{ topicId, topicLabel, count: 1, weightPercent: null, examHeavy: false }],
  pastStyle: { count: questions.length, questions },
};
const input = {
  service: {} as never, userId: "u", prepId: "p", isPremium: true, prepTitle: "Geometri",
  documentId: null, reservationId: "r", chargeKey: "k", blueprint,
  topics: [{ id: topicId, label: topicLabel, status: "ready", source_refs: [] }],
};
beforeEach(() => { write.mockReset(); });

it("K022 · kaynak soruyu ve numara eklenmiş kopyasını eski taslaktan ve yeni üretimden çıkarır", async () => {
  expect(questions).toHaveLength(4);
  write.mockResolvedValueOnce(reply(copied));
  const regular = await assembleMockExamQuestions({ ...input, blueprint: { ...blueprint, pastStyle: undefined } });
  expect(regular.ok).toBe(true);
  write.mockReset().mockResolvedValueOnce(reply("Soru 8: " + copied.toLocaleUpperCase("tr"))).mockResolvedValue(reply(fresh));
  const saved: string[] = [];
  const result = await assembleMockExamQuestions({
    ...input, prior: regular.questions,
    onCheckpoint: async ({ items }) => { saved.push(...items.map(item => item.text)); },
  });
  expect(result.ok).toBe(true);
  expect(result.questions.map(item => item.text)).toEqual([fresh]);
  expect(saved.every(text => text === fresh)).toBe(true);
  expect(write).toHaveBeenCalledTimes(2);
  expect(write.mock.calls.every(([request]) => request.heldReservationId === "r")).toBe(true);
  // Daha önce hazırlanmış bir kâğıt doğrudan kayıt yoluna gelse de yazılmasın.
  expect(await persistMockExam({ ...input, slots: regular.slots, questions: regular.questions })).toEqual({ ok: false });
});

it("K022 · yalnız kopya gelirse ek üretimde bile eksik kâğıt yayımlanmaz", async () => {
  write.mockResolvedValue(reply(copied));
  const result = await assembleMockExamQuestions({ ...input, maxWaves: 1 });
  expect(write.mock.calls.length).toBeGreaterThan(1);
  expect(result.ok).toBe(false);
  expect(result.questions).toHaveLength(0);
});

it("K022 · yazara örnek olarak gösterilmeyen kaynaktaki kökü de tanır", () => {
  const unsampled = "Köşegenleri her zaman birbirine dik olan paralelkenar hangisidir?";
  const original = originalForPlan({
    ...blueprint, pastStyle: { count: 25, questions, stemKeys: [pastStemKey(unsampled)] },
  });
  expect(original({ text: "25) " + unsampled })).toBe(false);
  expect(original({ text: "Bütün iç açıları ve kenarları eşit dörtgenin adı nedir?" })).toBe(false);
  expect(original({ text: fresh })).toBe(true);
});

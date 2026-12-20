import { expect, it } from "vitest";
import { scopedRubric } from "@/lib/learning/question-scope";
import { gradeRubricAnswer } from "@/lib/learning/mock-exam/grade";
import { gradeOralAnswer } from "@/lib/learning/oral-exam";
import { computeTopicPolicy, type PolicyEvidence } from "@/lib/learning/mastery-policy";

const prompt = "Yaprak neden yeşil görünür?";
const fact = "Klorofil kloroplastın içindeki yeşil pigmenttir.";
const mechanism = "Yeşil ışık yansır.";
const rubric = [{ criterion: fact, points: 4 }, { criterion: mechanism, points: 6 }];

it("nedensel açıklamayı sorulmayan konum yüzünden cezalandırmaz", () => {
  const kept = scopedRubric(prompt, rubric);
  expect(kept).toEqual([{ criterion: mechanism, points: 10 }]);
  expect(gradeRubricAnswer(mechanism, kept, [{ criterion: mechanism, quote: mechanism }]).earned).toBe(10);
  expect(gradeRubricAnswer("", kept, []).earned).toBe(0);
  expect(scopedRubric("Klorofil nerede bulunur ve yaprak neden yeşildir?", rubric)).toEqual(rubric);
  const graded = gradeOralAnswer({ prompt, expectedPoints: [fact, mechanism] }, mechanism, "", 0, [], [
    { point: fact, quote: "", status: "missing" },
    { point: mechanism, quote: mechanism, status: "covered" },
  ]);
  expect(graded.ratio).toBe(1);
  expect(graded.missing).toEqual([]);
});

it("aynı soruyu, aynı günün başarısını ve ipucunu gecikmeli kanıt saymaz", () => {
  const first: PolicyEvidence = { questionPreview: "Yaprak neden yeşil?", createdAt: "2026-01-01T10:00Z",
    attemptId: "a", sourceKind: "lesson_check", correct: true, hintAssisted: false, isFirstAttempt: true };
  const later = { ...first, attemptId: "b", sourceKind: "quiz", createdAt: "2026-01-02T11:00Z", questionPreview: "Kırmızı ışıkta ne değişir?" };
  const transfer = (row: PolicyEvidence) => computeTopicPolicy([row, first], new Date("2026-01-03")).delayedTransfer;
  expect(transfer(later)).toBe(true);
  expect(transfer({ ...later, createdAt: "2026-01-02T09:59:59.999Z" })).toBe(false);
  expect(transfer({ ...later, createdAt: "2026-01-02T10:00:00.000Z" })).toBe(true);
  expect(transfer({ ...later, questionPreview: "YAPRAK neden yeşil!" })).toBe(false);
  expect(transfer({ ...later, hintAssisted: true })).toBe(false);
  expect(transfer({ ...later, createdAt: first.createdAt })).toBe(false);
});
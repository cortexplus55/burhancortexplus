import { it, expect } from "vitest";
import { singleExamKey, isUsableExamQuestion } from "@/lib/learning/mock-exam/single-key";

const base = { question_type: "mcq", options: ["Bir", "İki", "Üç"], correct_answer: "Bir" };
it("eski ve yeni tekli cevap sütunlarının aynı şıkkı göstermesini ister", () => {
  expect(singleExamKey(base)).toBe("Bir");
  expect(singleExamKey({ ...base, correct_answers: [" Bir "] })).toBe("Bir");
  expect(singleExamKey({ ...base, correct_answer: null, correct_answers: ["İki"] })).toBe("İki");
  expect(singleExamKey({ options: ["|x|", "x"], correct_answer: "|x|" })).toBe("|x|");
});
it.each([
  { question_type: "multi_mcq" }, { correct_answers: ["Bir","İki"] },
  { question_type: null, correct_answers: ["Bir", "Üç"] }, { correct_answers: ["Üç"] },
  { correct_answers: ["Bir", "Bir"] }, { correct_answer: "Bir | İki" },
  { correct_answer: "Dört" }, { correct_answer: null }, { options: ["Bir", " Bir "] },
  { options: [] }, { options: "Bir" }, { correct_answers: [false] }, { correct_answers: "Bir" },
])("hatalı soruyu ilk anahtara kırpmaz %#", (override) => {
  const row = { ...base, ...override };
  expect(isUsableExamQuestion(row)).toBe(false);
  expect(singleExamKey(row)).toBeNull();
});
it("açık uçlu soruda seçenek anahtarı aramaz", () => {
  expect(isUsableExamQuestion({ question_type: "open", options: [] })).toBe(true);
  expect(isUsableExamQuestion({ question_type: "numeric" })).toBe(true);
});
it("doğru yanlış maddesinin seçenekleri saklanmadıysa bile anahtarı doğrular", () => {
  const q = { question_type: "true_false", options: [] };
  expect(isUsableExamQuestion({ ...q, correct_answer: "Doğru" })).toBe(true);
  expect(isUsableExamQuestion({ ...q, correct_answers: ["Doğru", "Yanlış"] })).toBe(false);
});

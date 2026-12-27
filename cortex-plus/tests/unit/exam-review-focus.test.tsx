// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { scoringKeyTerms } from "@/lib/learning/mock-exam/key-terms";
import { isUnansweredStep, mergeStepVerdicts, parseModelSteps, parseStoredSteps } from "@/lib/learning/mock-exam/work-steps";
import { ExamQuestionReviewClient } from "@/components/parity/exam-question-review-client";

vi.mock("@/components/parity/review-tools", () => ({ ReviewTools: () => null }));

afterEach(cleanup);

describe("Deneme incelemesinde anlamlı dönüt", () => {
  it("bilmiyorum satırı modelde ve eski kayıtta yeşil tik alamaz", () => {
    const text = "Bilmiyorum.";
    const line = { n: 1, text, status: "ok" } as const;
    expect(isUnansweredStep(text)).toBe(true);
    expect(isUnansweredStep("Bilmiyorum ama 2 + 2 = 4")).toBe(false);
    expect(parseModelSteps([{ n: 1, ok: true }], [text])).toEqual([]);
    expect(parseStoredSteps([line])[0]?.status).toBe("unknown");
    expect(mergeStepVerdicts([line], [line])[0]?.status).toBe("unknown");
  });

  it("anahtar kavramlarda iki ayrı cümle parçası birleşmez", () => {
    const modelAnswer = "Nakit tutma eğilimi arttıkça para çarpanı küçülür.";
    const terms = scoringKeyTerms({ rubric: [modelAnswer], modelAnswer,
      questionText: "Halkın nakit tutma eğilimi artarsa para çarpanı nasıl değişir?" });
    expect(terms.join(" ")).not.toContain("arttıkça para");
  });

  const question = {
    id: "1", question_text: "Doğru ifade hangisidir?", options: ["Elma", "Armut", "Erik"],
    correct_answer: "Elma", correct_answers: ["Elma", "Erik"],
  };
  const review = { id: "r1", question_id: "1", user_answer: "Armut", is_correct: false, liked: false, explanation: "Eski açıklama" };

  it("tek seçimde iki anahtar varsa ikisini de doğru diye yayımlamaz", () => {
    const { container } = render(<ExamQuestionReviewClient prepId="p" examId="e" examTitle="Test" score={0}
      questions={[{ ...question, question_type: "mcq" }]} reviews={[review]} />);
    expect(screen.getByText(/Cevap anahtarında tutarsızlık/)).toBeTruthy();
    expect(screen.queryByText("Eski açıklama")).toBeNull();
    expect(container.querySelectorAll('.er-pair [data-result="dogru"]')).toHaveLength(0);
    expect(screen.queryByText("Doğru Yanıt")).toBeNull();
  });

  it("eski çoklu anahtarı çözerek karışık seçimlerin her birini kendi sonucuyla gösterir", () => {
    const { container } = render(<ExamQuestionReviewClient prepId="p" examId="e" examTitle="Test" score={0}
      questions={[{ ...question, question_type: "multi_mcq", correct_answer: "Elma|Erik", correct_answers: null }]}
      reviews={[{ ...review, user_answer: "Elma|Armut" }]} />);
    expect(screen.getByText("Çoklu seçim · 2 doğru seçenek")).toBeTruthy();
    expect(container.querySelector('.er-answer-line[data-result="dogru"]')?.textContent).toContain("Elma");
    expect(container.querySelector('.er-answer-line[data-result="yanlis"]')?.textContent).toContain("Armut");
  });

  it("çoklu seçimde öğrencinin doğru işaretlediği seçenekler iki kez yazılmaz", () => {
    const { container } = render(<ExamQuestionReviewClient prepId="p" examId="e" examTitle="Test" score={100}
      questions={[{ ...question, question_type: "multi_mcq" }]}
      reviews={[{ ...review, user_answer: "Erik|Elma", is_correct: true }]} />);
    expect(screen.getByText("Çoklu seçim · 2 doğru seçenek")).toBeTruthy();
    expect(container.querySelectorAll(".er-answer")).toHaveLength(1);
    expect(container.querySelectorAll(".er-answer-line")).toHaveLength(2);
  });
});

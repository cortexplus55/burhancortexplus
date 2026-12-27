// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

  it.each([
    { ...question, question_type: "mcq" },
    { ...question, question_type: "multi_mcq", correct_answer: "Elma|Erik", correct_answers: null },
    { ...question, question_type: "multi_mcq" },
    { ...question, correct_answers: ["Erik"] },
  ])("tutarsız eski soruyu sonuçlardan ayırır, ilk anahtarı seçmez %#", (invalid) => {
    const { container } = render(<ExamQuestionReviewClient prepId="p" examId="e" examTitle="Test" score={87}
      questions={[invalid]} reviews={[review]} />);
    expect(screen.getByText(/Kayıtlı puanın 87/)).toBeTruthy();
    expect(screen.queryByText("Eski açıklama")).toBeNull();
    expect(container.querySelectorAll(".er-answer, .er-card")).toHaveLength(0);
    expect(screen.queryByText("Yanlış")).toBeNull();
  });

  it("ana görünümde ve tüm şıklarda doğru cevabı bir kez gösterir", () => {
    const { container } = render(<ExamQuestionReviewClient prepId="p" examId="e" examTitle="Test" score={70}
      questions={[question,{...question,id:"2",correct_answers:["Elma"]}]}
      reviews={[review,{...review,id:"r2",question_id:"2"}]} />);
    expect(screen.getByText("Yanlış")).toBeTruthy();
    expect(screen.getByText("Elma")).toBeTruthy();
    expect(screen.queryByText("Erik")).toBeNull();
    expect(container.querySelectorAll('.er-answer[data-result="dogru"]')).toHaveLength(1);
    fireEvent.click(screen.getByRole("button",{name:"Tüm şıklar"}));
    expect(container.querySelectorAll('.er-option[data-result="dogru"]')).toHaveLength(1);
    expect(screen.getByText("Erik")).toBeTruthy();
    expect(screen.getAllByText("Elma")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button",{name:"Sorular"}));
    expect(screen.getByText("1 soruda 0 doğru")).toBeTruthy();
    expect(screen.getByText(/1 soru iptal edildi/)).toBeTruthy();
    expect(screen.getByText("70")).toBeTruthy();
  });
});

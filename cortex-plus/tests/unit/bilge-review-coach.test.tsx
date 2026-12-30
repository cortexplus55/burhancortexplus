// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ExamQuestionReviewClient } from "@/components/parity/exam-question-review-client";

const audio = vi.hoisted(() => ({ play: vi.fn(), stop: vi.fn(), prime: vi.fn() }));
vi.mock("@/lib/teacher/tutor-voice", () => ({ primeTutorVoice: audio.prime, playTutorVoice: audio.play }));
vi.mock("@/components/parity/review-tools", () => ({ ReviewTools: () => null }));
vi.mock("@/components/paywall/credit-gate", () => ({ CreditGate: () => null }));
vi.mock("@/components/markdown", () => ({ Markdown: ({ content }: { content: string }) => <p>{content}</p> }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const questions = Array.from({ length: 4 }, (_, i) => ({
  id: "q" + i, question_text: "Örnek " + (i + 1) + " için ne olur?",
  options: ["Artar", "Azalır"], correct_answer: "Artar", question_type: "mcq",
}));
const reviews = questions.map(q => ({
  id: "r" + q.id, question_id: q.id, user_answer: "Azalır", is_correct: false, explanation: "Yeni değer daha büyük.",
  liked: false, verdict: "yanlis", pending: false,
}));
function button(name: string) { return screen.getByRole("button", { name }); }
function open(number: number) {
  fireEvent.click(button("Bilge’ye sor"));
  fireEvent.click(button("Bilge ile tahtada çalış"));
  return screen.findByRole("dialog", {name: "Bilge · Soru " + number}, {timeout: 5000});
}
function ask(root: HTMLElement, text: string) {
  fireEvent.change(within(root).getByRole("textbox"), { target: { value: text } });
  fireEvent.click(within(root).getByRole("button", { name: "Gönder" }));
}
beforeEach(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable:true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable:true, value(this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event("close"));
    } },
  });
});
it("K029 • üçüncü soruda sesli açıklama, dördüncüde boş tahta, geç gelen yanıt yalnız üçüncü soruda", async () => {
  let release!: (value: Response) => void;
  const send = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { release = resolve; }))
    .mockResolvedValueOnce(Response.json({ reply: "Dördüncü sorunun yanıtı." }));
  vi.stubGlobal("fetch", send);
  audio.play.mockReturnValue(audio.stop);
  render(<ExamQuestionReviewClient prepId="prep" examId="exam" examTitle="Deneme" score={40} questions={questions} reviews={reviews} />);
  fireEvent.click(button("Sonraki soru"));
  fireEvent.click(button("Sonraki soru"));
  const three = await open(3);
  expect(send).not.toHaveBeenCalled();
  expect(audio.play).not.toHaveBeenCalled();
  const summary = within(three).getByText("Soru ve yanıtın");
  fireEvent.click(summary);
  expect(summary.closest("details")?.open).toBe(false);
  ask(three, "Üçüncüyü açıkla.");
  expect(JSON.parse(send.mock.calls[0][1].body)).toMatchObject({ review: { examId: "exam", questionId: "q2", reviewId: "rq2" } });
  fireEvent.click(button("İncelemeye dön"));
  fireEvent.click(button("Sonraki soru"));
  const four = await open(4);
  expect(within(four).queryByText("Üçüncüyü açıkla.")).toBeNull();
  await act(async () => release(Response.json({ reply: "Üçüncü sorunun yanıtı." })));
  expect(within(four).queryByText("Üçüncü sorunun yanıtı.")).toBeNull();
  ask(four, "Dördüncüyü açıkla.");
  await within(four).findByText("Dördüncü sorunun yanıtı.");
  const payload = JSON.parse(send.mock.calls[1][1].body);
  expect(payload.messages).toEqual([{role: "user", content: "Dördüncüyü açıkla."}]);
  expect(payload).not.toHaveProperty("itemText");
  fireEvent.click(button("İncelemeye dön"));
  fireEvent.click(button("Önceki soru"));
  const again = await open(3);
  expect(within(again).getByText("Üçüncü sorunun yanıtı.")).toBeTruthy();
  fireEvent.click(within(again).getByRole("button", { name: /Dinle · en çok/ }));
  expect(audio.play).toHaveBeenCalledWith("Üçüncü sorunun yanıtı.", expect.objectContaining({ singleRequest: true }));
  fireEvent.click(button("İncelemeye dön"));
  expect(audio.stop).toHaveBeenCalledOnce();
  expect(screen.getByRole("article", { name: "Soru 3" })).toBeTruthy();
});

it("K029 · geri açılış doğru soruyu ve öğretmeni getirir, kayıt okunurken yeniden üretmez", async () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  const coachHistory = {latest:"rq2",turns:{rq2:[
    {role:"user" as const,content:"Neden yükseliyor?"},
    {role:"assistant" as const,content:"Önce iki değeri karşılaştır.",teacher:"Duru"},
  ]}};
  render(<ExamQuestionReviewClient prepId="prep" examId="exam" examTitle="Deneme" score={40}
    teacherName="Duru" questions={questions} reviews={reviews} coachHistory={coachHistory} />);
  fireEvent.click(button("Bilge’ye sor"));
  fireEvent.click(button("Bilge ile tahtada çalış"));
  const three = await screen.findByRole("dialog", {name:"Duru · Soru 3"});
  expect(within(three).getByText("Neden yükseliyor?")).toBeTruthy();
  expect(within(three).getByText("Önce iki değeri karşılaştır.")).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
});

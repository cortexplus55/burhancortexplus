// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ExamQuestionReviewClient } from "@/components/parity/exam-question-review-client";
import { DeferredPractice } from "@/components/parity/exam-review-practice";
import { POST } from "@/app/api/learning/exam/review-actions/route";
import { fakeSupabase } from "./helpers/query-recorder";

const guard = vi.hoisted(() => vi.fn());
const selection = vi.hoisted(() => vi.fn());
vi.mock("@/lib/env", () => ({ env: { APP_SECRET: "local-test" } }));
vi.mock("@/lib/admin/feature-flags", () => ({ SPACED_REVIEW_FLAG: "review", isFeatureEnabled: () => true }));
vi.mock("@/lib/learning/uncertain-review", () => ({ poolReviewSelection: selection }));
vi.mock("@/lib/api/guards", () => ({
  withUser: guard, errorResponse: (status: number, error: string) => Response.json({ error }, { status }),
}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const examId = "ca895be0-bd38-483d-8ffe-cde97a2e5d99";
const questions = ["Konum", "Hız", "İvme", "Konum", "Konum", "Hız", "Konum", "Konum", "İvme"].map((topic_label, i) => ({
  id: `1f2e3d4c-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
  question_text: `Örnek ${i + 1} için geçerli ifade hangisidir?`, topic_label,
  options: ["Artar", "Azalır", "Değişmez"], correct_answer: "Artar", question_type: "mcq",
  option_why: ["Artış beklenir.", "Azalma koşulu yok.", "Sabit kalmaz."],
}));
const reviews = questions.map((q, i) => ({
  id: "r-" + q.id, question_id: q.id, user_answer: i === 8 ? "" : "Azalır", is_correct: false,
  explanation: "Başlangıç ve son durumu karşılaştır.", liked: false, verdict: i === 8 ? "bos" : "yanlis",
}));
const props = { prepId: "prep", examId, examTitle: "Fizik", score: 0, questions, reviews };
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

it("K030 · sekiz yanlış ve süre boşundan başlayan çalışma şimdi ve plan yeniden açılınca aynı konuda değerlendirilir", async () => {
  const outOfTime = [questions[8]!.id];
  const db = fakeSupabase(call => {
    if (call.table === "practice_exams") return { data: { exam_prep_id: "prep" } };
    if (call.table === "exam_preps") return { data: { id: "prep" } };
    if (call.table === "practice_exam_attempts") return { data: { id: "attempt", analysis: JSON.stringify({ outOfTime }) } };
    if (call.table === "practice_exam_questions") return { data: questions };
    if (call.table === "practice_exam_item_reviews") return { data: reviews };
    if (call.table === "question_reports") return { data: [] };
    if (call.table === "exam_prep_nodes") return { data: [{ id: "n", kind: "written_exam", status: "done", sort_order: 4 }] };
  });
  guard.mockResolvedValue({ ok: true, ctx: { service: db.service, userId: "student" } });
  selection.mockResolvedValue({ itemId: "bc697605-4d68-4114-9421-519a6e142f44", exercise: {
    mode: "choice", prompt: "Araç 4 saniyede 20 metre ilerliyor. Ortalama sürati nedir?",
    options: ["4 m/s", "5 m/s"], correct: ["5 m/s"], explanation: "20 bölü 4 eşittir 5.",
  } });
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => POST(new Request("http://localhost" + url, init)));
  const view = render(<ExamQuestionReviewClient {...props} initialOutOfTime={outOfTime} />);
  click("Sorular");
  expect(screen.getByText(/Süre yetmedi · 1 soru/)).toBeTruthy();
  fireEvent.click(screen.getByText("Konulara göre tekrar · 3 konu"));
  expect(screen.getByText("Konum · 5 soru")).toBeTruthy();
  expect(screen.getByText("İvme · 1 soru")).toBeTruthy();
  fireEvent.click(screen.getByText("Hız · 2 soru"));
  click("Planıma ekle");
  await screen.findByText("Bu konu çalışma planında.");
  const plan = db.rpcCalls[0]!.args as { p_session_meta: { mockReview: { examId: string; firstQuestionId: string } } };
  const saved = plan.p_session_meta.mockReview;
  expect(saved).toEqual({ examId, firstQuestionId: questions[1]!.id });
  async function answer(choice: RegExp, result: string) {
    await screen.findByText("Kısa hatırlatma");
    expect(screen.getByText("Başlangıç ve son durumu karşılaştır.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Araç 4 saniyede/ })).toBeTruthy();
    expect(screen.queryByText("20 bölü 4 eşittir 5.")).toBeNull();
    click(choice);
    click("Kontrol et");
    await screen.findByText("20 bölü 4 eşittir 5.");
    expect(screen.getByRole("heading", { name: result })).toBeTruthy();
  }
  click("Şimdi çalış");
  await answer(/4 m\/s/, "Yanlış");
  view.unmount();
  render(<DeferredPractice prepId="prep" review={saved} />);
  await answer(/5 m\/s/, "Doğru");
  expect(selection).toHaveBeenCalledTimes(4);
  expect(selection.mock.calls.every(call => call[3] === "Hız")).toBe(true);
  expect(db.rpcCalls).toHaveLength(1);
  expect(db.calls.every(c => c.op === "select")).toBe(true);
});

it("K027 · filtresiz tur, Bilge, tüm şıklar ve itiraz sonrası düzelen soru haritada korunur", async () => {
  // jsdom HTMLDialogElement üzerinde tarayıcının iki yerleşik işlemini uygula.
  const rows = ["dogru", "yanlis", "kismen", "bos"].map((verdict, i) => ({
    ...reviews[i]!, verdict, is_correct: i === 0, user_answer: ["Artar", "Azalır", "Azalır", ""][i]!,
  }));
  const post = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({
    message: "Düzeltildi.", verdict: "valid", action: "fix", correctedKey: ["Azalır"],
    explanation: "Bu örnekte değer azalır.", score: 50,
  }));
  vi.stubGlobal("fetch", post);
  const view = render(<ExamQuestionReviewClient {...props} score={25} questions={questions.slice(0,4)} reviews={rows} />);
  expect(screen.getByRole("article", { name: "Soru 2" })).toBeTruthy();
  click("Bilge’ye sor");
  expect(screen.getByLabelText("Bilge’nin tahtası").textContent).toContain("Artış beklenir.");
  click("Tüm şıklar");
  expect(screen.getByLabelText("Tüm seçenekler").textContent).toContain("Değişmez");
  const dialog = view.container.querySelector("dialog")!;
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  click("Soru araçları");
  click(/Soruda Hata Bildir/);
  fireEvent.click(screen.getByRole("radio", { name: "Cevap anahtarı hatalı" }));
  await act(async () => { click("Bildir"); });
  expect(JSON.parse(String(post.mock.calls[0]![1].body))).toMatchObject({ targetId: examId, questionRef: questions[1]!.id });
  expect(screen.getByRole("article", { name: "Soru 2" })).toBeTruthy();
  for (const link of screen.getAllByRole("link", { name: "Sonuca dön" })) expect(link.getAttribute("href")).toContain("score=50");
  click("Sorular");
  expect(screen.getByRole("button", { name: /^Soru 2, Doğru/i }).getAttribute("aria-current")).toBe("true");
  expect(screen.getByText("50")).toBeTruthy();
});

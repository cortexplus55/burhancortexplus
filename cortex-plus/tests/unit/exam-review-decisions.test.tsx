// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DeferredPractice } from "@/components/parity/exam-review-practice";
import { ExamQuestionReviewClient } from "@/components/parity/exam-question-review-client";
import { examFocus, reviewNotes } from "@/lib/learning/mock-exam/review-followup";

vi.mock("@/components/parity/review-tools", () => ({ ReviewTools: () => null }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const questions = Array.from({ length: 12 }, (_, i) => ({
  id: String(i), question_text: `Örnek ${i} için geçerli ifade hangisidir?`,
  topic_label: i < 6 ? "Konum" : i < 10 ? "Hız" : "İvme",
  options: ["Artar", "Azalır", "Değişmez"], correct_answer: "Artar", question_type: "mcq",
  option_why: ["Artış beklenir.", "Azalma koşulu yok.", "Sabit kalmaz."],
}));
const reviews = questions.map(q => ({
  id: "r-" + q.id, question_id: q.id, user_answer: "Azalır", is_correct: false, explanation: "Başlangıç ve son durum farklıdır.",
  liked: false, verdict: "yanlis", pending: false,
}));
const props = { prepId: "p1", examId: "e1", examTitle: "Fizik", score: 30, questions, reviews };
describe("Deneme sonrası kararlar", () => {
  it("K027 · ilk turda eksiklerden başlar, haritanın numarasını ve soru bağını korur", () => {
    const first = ["dogru", "yanlis", "kismen", "bos"].map((verdict, i) => ({
      ...reviews[i], verdict, is_correct: i === 0, user_answer: ["Artar", "Azalır", "Azalır", ""][i],
    }));
    render(<ExamQuestionReviewClient {...props} questions={questions.slice(0, 4)} reviews={first} />);
    expect(screen.getByRole("article", { name: "Soru 2" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sonraki soru" }));
    expect(screen.getByRole("article", { name: "Soru 3" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sorular" }));
    const cells = screen.getAllByRole("button", { name: /^Soru [1-4],/ });
    expect(cells.map(c => c.textContent)).toEqual(["1", "2", "3", "4"]);
    expect(cells[2].getAttribute("aria-current")).toBe("true");
    fireEvent.click(cells[3]);
    expect(screen.getByRole("article", { name: "Soru 4" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sonraki soru" }));
    expect(screen.getByRole("article", { name: "Soru 1" })).toBeTruthy();
  });

  it("önce kendi yanıtını, sonra doğruyu gösterir, Bilge doğru ve seçili şıkkı birlikte açıklar", () => {
    const { container } = render(<ExamQuestionReviewClient {...props} />);
    expect(Array.from(container.querySelectorAll(".er-answer h3"), n => n.textContent)).toEqual(["Senin yanıtın", "Doğru yanıt"]);
    fireEvent.click(screen.getByRole("button", { name: "Bilge’ye sor" }));
    const board = screen.getByLabelText("Bilge’nin tahtası");
    expect(board.textContent).toContain("Azalma koşulu yok.");
    expect(board.textContent).toContain("Artış beklenir.");
    expect(board.textContent).not.toContain("Sabit kalmaz.");
  });
  it("incelenen soruyu puanı değiştirmeden eksik konudan çıkarır", () => {
    const pending = reviews.map((r, i) => ({ ...r, pending: i < 4 }));
    expect(examFocus(questions, pending)?.topicTitle).toBe("Hız");
    render(<ExamQuestionReviewClient {...props} reviews={pending} />);
    expect(screen.getByText(/İnceleniyor/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sorular" }));
    expect(screen.getByText("30")).toBeTruthy();
  });
  it("en yararlı tek konu ile tekrar önerir, öğrenci isterse puansız tekrar açar", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    render(<ExamQuestionReviewClient {...props} initialFilter="wrong" />);
    expect(screen.getByText("Konum")).toBeTruthy();
    expect(screen.getByText(/Yaklaşık 6 dk/)).toBeTruthy();
    expect(screen.queryByText("Hız")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Şimdi çalış" }));
    expect(screen.queryByText("Doğru yanıt")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: /Azalır/ }));
    fireEvent.click(screen.getByRole("button", { name: "Kontrol et" }));
    expect(screen.getByText("Doğru yanıt")).toBeTruthy();
  });
  it("5.10 · üç konuda 12 yanlışla tek önerinin gerekçesini ve süresini gösterir, plana ekler ve hemen çalıştırır", async () => {
    const post = vi.fn()
      .mockResolvedValueOnce(Response.json({ ok: true, saved: "added" }))
      .mockResolvedValueOnce(Response.json({ itemId: "abc", proof: "ticket", prompt: "Farklı örnek nedir?", options: ["Bir", "İki"] }));
    vi.stubGlobal("fetch", post);
    const { container } = render(<ExamQuestionReviewClient {...props} initialFilter="wrong" />);
    expect(container.querySelectorAll(".er-proposal")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Konum" })).toBeTruthy();
    expect(screen.getByText(/Bu konuda 6 yanlış yanıtın var/)).toBeTruthy();
    expect(screen.getByText(/Yaklaşık 6 dk/)).toBeTruthy();
    expect(screen.queryByText("Hız")).toBeNull();
    expect(screen.queryByText("İvme")).toBeNull();
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Planıma ekle" }));
    await screen.findByText("Bu konu çalışma planında.");
    expect(screen.getByRole("button", { name: "Planında" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Şimdi çalış" }));
    await screen.findByText("Kısa hatırlatma");
    expect(screen.getByRole("heading", { name: /Farklı örnek/ })).toBeTruthy();
    expect(post.mock.calls.map(([url, init]) => [url, JSON.parse(init.body)])).toEqual([
      ["/api/learning/exam/review-actions", { action: "plan", firstQuestionId: "0", examId: "e1" }],
      ["/api/learning/exam/review-actions", { action: "practice", firstQuestionId: "0", examId: "e1" }],
    ]);
  });

  it("K030 · açıklamadan sonra farklı örneği gösterir, yalnız kontrolden sonra çözümü açar", async () => {
    const post = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ itemId: "abc", proof: "ticket", prompt: "Farklı örnek nedir?", options: ["Bir", "İki"] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ correct: true, explanation: "Yeni örneğin çözümü." }) });
    vi.stubGlobal("fetch", post);
    render(<ExamQuestionReviewClient {...props} initialFilter="wrong" />);
    fireEvent.click(screen.getByRole("button", { name: "Şimdi çalış" }));
    await screen.findByText("Kısa hatırlatma");
    expect(screen.getByRole("heading", { name: /Farklı örnek/ })).toBeTruthy();
    expect(screen.queryByText("Yeni örneğin çözümü.")).toBeNull();
    expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({ action: "practice", firstQuestionId: "0", examId: "e1" });
    fireEvent.click(screen.getByRole("button", { name: /İki/ }));
    fireEvent.click(screen.getByRole("button", { name: "Kontrol et" }));
    await screen.findByText("Yeni örneğin çözümü.");
    expect(JSON.parse(post.mock.calls[1][1].body).answer).toEqual({ itemId: "abc", proof: "ticket", choice: "İki" });
  });

  it("K030 · plandan açılan konu yalnız işaret edilen soru için ücretsiz örnek ister", async () => {
    const post = vi.fn().mockResolvedValue({ ok: true, json: async () => ({
      itemId: "abc", proof: "ticket", prompt: "Yeni örnek?", options: ["Bir", "İki"], lesson: "Kayıtlı açıklama",
    }) });
    vi.stubGlobal("fetch", post);
    render(<DeferredPractice prepId="prep" review={{ examId:"e", firstQuestionId:"q2" }} />);
    await screen.findByText("Kayıtlı açıklama");
    expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({ action: "practice", examId: "e", firstQuestionId: "q2" });
    expect(screen.getByRole("heading", { name: /Yeni örnek/ })).toBeTruthy();
  });
  it("K030 · içerik değişince eski yanıtı başka soruya taşımaz, öğrenci isterse güncel örneği açar", async () => {
    const post = vi.fn()
      .mockResolvedValueOnce(Response.json({ itemId: "one", proof: "v1", prompt: "İlk örnek?", options: ["Bir", "İki"] }))
      .mockResolvedValueOnce(Response.json({}, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ itemId: "two", proof: "v2", prompt: "Güncel örnek?", options: ["Bir", "Üç"] }));
    vi.stubGlobal("fetch", post);
    render(<DeferredPractice prepId="prep" review={{ examId: "e", firstQuestionId: "q" }} />);
    fireEvent.click(await screen.findByRole("button", { name: /Bir/ }));
    fireEvent.click(screen.getByRole("button", { name: "Kontrol et" }));
    const refresh = await screen.findByRole("button", { name: "Güncel örneği aç" });
    expect(screen.getByRole("status").textContent).toContain("değerlendirilmedi");
    expect(post).toHaveBeenCalledTimes(2);
    fireEvent.click(refresh);
    await screen.findByText("Güncel örnek?");
    expect(JSON.parse(post.mock.calls[2][1].body)).toEqual({ action: "practice", examId: "e", firstQuestionId: "q" });
    expect(screen.getByRole("button", { name: "Kontrol et" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: /Bir/ }).getAttribute("aria-pressed")).toBe("false");
  });
  it("K030 · havuz kapalıysa ücret veya üretim çağrısı olmadan kayıtlı sorulara döner", async () => {
    const post = vi.fn().mockResolvedValue({ ok: false, status: 409 });
    vi.stubGlobal("fetch", post);
    render(<DeferredPractice prepId="prep" review={{ examId:"e", firstQuestionId:"q2" }} />);
    await screen.findByText(/Kredi kullanılmadı/);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/deneme-sinavlari/prep/deneme/e/incele?filtre=yanlis");
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("K032 · yalnız kararsız işaretlenen doğru için izinle başka soru ister", async () => {
    const post = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", post);
    const recorded = reviews.slice(0, 2).map((r, i) => ({
      ...r, is_correct: true, verdict: "dogru", user_answer: "Artar", uncertain: i === 1, choiceChanges: i,
    }));
    render(<ExamQuestionReviewClient {...props} questions={questions.slice(0, 2)} reviews={recorded} reviewEnabled />);
    expect(screen.queryByText("Farklı bir soruyla tekrar et")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sonraki soru" }));
    expect(screen.getByText(/Seçimini 1 kez değiştirdin/)).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Farklı bir soruyla tekrar et"));
    await screen.findByText("Farklı soru tekrar listende. Puanın değişmedi.");
    expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({ action: "verify", questionId: "1", examId: "e1" });
  });

  it("K030 · sekiz yanlışı üç konuda toplar, süreyi ayırır ve yalnız seçilen konuyu planlar", async () => {
    const topics = ["A", "B", "C", "A", "A", "B", "A", "A", "C"];
    const exam = topics.map((topic_label, i) => ({ ...questions[i], topic_label }));
    const recorded = reviews.slice(0, 9).map((row, i) => i === 8 ? { ...row, verdict: "bos", user_answer: "" } : row);
    const post = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", post);
    render(<ExamQuestionReviewClient {...props} questions={exam} reviews={recorded} initialOutOfTime={["8"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Sorular" }));
    expect(screen.getByText(/Süre yetmedi · 1 soru/)).toBeTruthy();
    fireEvent.click(screen.getByText("Konulara göre tekrar · 3 konu"));
    expect(screen.getByText("A · 5 soru")).toBeTruthy();
    expect(screen.getByText("C · 1 soru")).toBeTruthy();
    fireEvent.click(screen.getByText("B · 2 soru"));
    fireEvent.click(screen.getByRole("button", { name: "Planıma ekle" }));
    await screen.findByText("Bu konu çalışma planında.");
    expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({ action: "plan", firstQuestionId: "1", examId: "e1" });
    fireEvent.click(screen.getByRole("button", { name: "Şimdi çalış" }));
    expect(await screen.findByRole("heading", { name: /Örnek 1/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sonraki soru" }));
    expect(screen.getByRole("heading", { name: /Örnek 5/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sonraki soru" })).toBeNull();
  });

  it("K030 · eski sayfada süre işareti kaydedilirken diğer cihazın yeni işaretlerini denetim için açar", async () => {
    const blanks = reviews.map(r => ({ ...r, verdict: "bos", user_answer: "" }));
    const post = vi.fn().mockResolvedValueOnce(Response.json({ savedQuestionIds: ["1"] }, { status: 409 }));
    vi.stubGlobal("fetch", post);
    render(<ExamQuestionReviewClient {...props} reviews={blanks} />);
    fireEvent.click(screen.getByRole("button", { name: "Sorular" }));
    fireEvent.click(screen.getByRole("button", { name: "Sürem yetmedi" }));
    fireEvent.click(screen.getByRole("button", { name: "Soru 1, Boş" }));
    fireEvent.click(screen.getByRole("button", { name: "Kaydet · 1 soru" }));
    await screen.findByText(/Başka bir cihazda kaydedilen/);
    expect(screen.getByRole("button", { name: "Soru 1, Boş" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: /Soru 2, Boş/ }).getAttribute("aria-pressed")).toBe("true");
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("sekiz boştan yalnız seçilen üçüne süre nedeni kaydeder", async () => {
    const blanks = reviews.map((r, i) => i < 8 ? { ...r, verdict: "bos", user_answer: "" } : r);
    const post = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", post);
    render(<ExamQuestionReviewClient {...props} reviews={blanks} />);
    fireEvent.click(screen.getByRole("button", { name: "Sorular" }));
    fireEvent.click(screen.getByRole("button", { name: "Sürem yetmedi" }));
    expect(screen.getAllByRole("button", { name: /, Boş/ })).toHaveLength(8);
    for (const n of [1, 3, 7]) fireEvent.click(screen.getByRole("button", { name: `Soru ${n}, Boş` }));
    fireEvent.click(screen.getByRole("button", { name: "Kaydet · 3 soru" }));
    await waitFor(() => expect(screen.getByText(/3 soruyu süre nedeniyle/)).toBeTruthy());
    expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({ action: "time", previousQuestionIds: [], questionIds: ["0", "2", "6"], examId: "e1" });
    expect(reviewNotes('{"outOfTime":["0",false,"2","6"]}').outOfTime).toEqual(["0", "2", "6"]);
  });
});

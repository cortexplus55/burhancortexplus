import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/learning/exam-prep/voice/route";

const h = vi.hoisted(() => ({
  prep: "11111111-1111-4111-8111-111111111111", node: "22222222-2222-4222-8222-222222222222",
  found: true, lang: "tr", screen: vi.fn(), reserve: vi.fn(), model: vi.fn(), commit: vi.fn(), refund: vi.fn(),
}));
vi.mock("@/lib/api/guards", () => ({
  withUser: async () => ({ ok: true, ctx: { userId: "learner", userMetadata: {}, service: {
    from: (table: string) => ({
      select() { return this; }, eq() { return this; },
      async maybeSingle() {
        if (table === "exam_preps") return { data: { id: h.prep, title: "Ders", learning_preferences: h.lang } };
        if (table === "exam_prep_nodes") return { data: h.found ? { session_meta: null } : null };
        throw new Error("Unexpected table " + table);
      },
    }),
  } } }),
  errorResponse: (status: number, error: string, extras = {}) => Response.json({ error, code: error, ...extras }, { status }),
  creditRefusalResponse: () => Response.json({}, { status: 402 }),
}));
vi.mock("@/lib/env", () => ({ env: { OPENAI_API_KEY: "local-test-only" } }));
vi.mock("@/lib/ai/student-input-guard", () => ({
  screenStudentInput: h.screen,
  blockedInputResponse: () => Response.json({ code: "safety_support", creditsUsed: 0 }, { status: 422 }),
}));
vi.mock("@/lib/ai/openai-client", () => ({ openaiClient: () => ({}) }));
vi.mock("@/lib/ai/model-router", () => ({ contentModel: () => "test" }));
vi.mock("@/lib/ai/teacher-tutor-run", () => ({ runTeacherTutor: h.model }));
vi.mock("@/lib/credits/service", () => ({
  reserveCredits: h.reserve, commitCredits: h.commit, refundCredits: h.refund, recordUsage: vi.fn(),
}));
vi.mock("@/lib/documents/teacher-analysis-run", () => ({ loadPrepDocumentIds: async () => [] }));
vi.mock("@/lib/documents/clean-pages", () => ({}));
vi.mock("@/lib/learning/studio-teacher-source", () => ({}));
vi.mock("@/lib/learning/teaching-standards", () => ({ parseSessionMeta: () => null }));
vi.mock("@/lib/learning/teacher-brain", () => ({ prepLanguage: () => h.lang }));
vi.mock("@/lib/learning/student-memory", () => ({
  loadStudentMemory: async () => null, studentMemoryLines: () => [],
}));
vi.mock("@/lib/learning/tutor-answer", () => ({}));
vi.mock("@/lib/learning/tutor-reply", () => ({}));
vi.mock("@/lib/ai/chat-citations", () => ({}));
vi.mock("@/lib/learning/oral-exam-chrome", () => ({ oralTeacherStyleLine: () => "" }));

beforeEach(() => {
  vi.clearAllMocks();
  h.lang = "tr";
  h.found = true;
  h.screen.mockResolvedValue({ blocked: false });
  h.reserve.mockResolvedValue({ ok: true, reservationId: "test" });
  h.refund.mockResolvedValue(undefined);
  h.model.mockResolvedValue({ ok: true, content: "Bir örnek üzerinden gidelim." });
});
const student = { role: "user", content: "Soru istemiyorum, sadece anlat." };
const teacher = { role: "assistant", content: "Kesirlerden başlayalım." };
function submit(messages: unknown[], kind = "qa", operationId?: string, afterPause?: boolean) {
  return POST(new Request("https://example.invalid/api/learning/exam-prep/voice", {
    method: "POST", body: JSON.stringify({ prepId: h.prep, nodeId: h.node, topicLabel: "Kesirler", messages, kind, operationId, afterPause }),
  }));
}

it("eksik düğüm, boş öğrenci sözü veya yarım geçmiş kredi harcamaz", async () => {
  expect((await submit([teacher])).status).toBe(400);
  expect((await submit([{ ...student, content: "   " }])).status).toBe(400);
  h.found = false;
  expect((await submit([student])).status).toBe(404);
  expect(h.reserve).not.toHaveBeenCalled();
  expect(h.model).not.toHaveBeenCalled();
});

it("öğrencinin son sözünü kredi ve modelden önce denetler", async () => {
  h.screen.mockResolvedValueOnce({ blocked: true, action: "support" });
  const res = await submit([teacher, student]);
  expect(res.status).toBe(422);
  expect(await res.json()).toMatchObject({ creditsUsed: 0 });
  expect(h.screen.mock.calls[0][1].text).toBe(student.content);
  expect(h.reserve).not.toHaveBeenCalled();
  expect(h.model).not.toHaveBeenCalled();
});

it("tek soruyla açar, öğrenci soru istemediğinde anlatımı seçer", async () => {
  expect((await submit([])).status).toBe(200);
  expect(h.model.mock.calls[0][0].message).toContain("tek kısa soru sor ve yanıtımı bekle");
  expect(h.screen).not.toHaveBeenCalled();
  expect((await submit([teacher, student])).status).toBe(200);
  const args = h.model.mock.calls[1][0];
  expect(args.history).toEqual([teacher]);
  expect(args.message).toBe(student.content);
  expect(args.turnLines.join(" ")).toContain("takip sorusu ekleme");
  expect(args.context.learnerLines.join(" ")).not.toContain("bir soru sor ve cevabı bekle");
  expect(h.commit).toHaveBeenCalledTimes(2);
});

it("İngilizce ders ile sözlü sınavı ayırır", async () => {
  h.lang = "en";
  await submit([]);
  expect(h.model.mock.calls[0][0].context.learnerLines[0]).toContain("VOICE LESSON");
  await submit([], "oral");
  expect(h.model.mock.calls[1][0].context.learnerLines[0]).toContain("VOICE ORAL EXAM");
});

const prompt = { role: "assistant", content: "Bir yarım kaç çeyrek eder?" };

it.each([["qa", "Bekle"], ["oral", "Dur"], ["oral", "Duraklat"], ["qa", "Pause"]])(
  "%s modunda %s ve ardından devam et soruyu, tur hakkını ve krediyi korur", async (kind, content) => {
    if (content === "Pause") h.lang = "en";
    const history = [prompt, student, prompt, student, prompt, student, prompt];
    const pause = await submit([...history, { ...student, content }], kind);
    expect(await pause.json()).toMatchObject({ pause: true, creditsUsed: 0, done: false });
    const resume = await submit([...history, { ...student, content: h.lang === "en" ? "Resume" : "Devam et" }], kind, undefined, true);
    expect(await resume.json()).toMatchObject({ resumed: true, creditsUsed: 0, done: false });
    expect(h.screen).toHaveBeenCalledTimes(2);
    expect(h.reserve).not.toHaveBeenCalled();
    expect(h.commit).not.toHaveBeenCalled();
    expect(h.model).not.toHaveBeenCalled();
  },
);

it("duraklama sonrasında süre cevabını bekleme komutu saymaz", async () => {
  const result = await submit([{ ...prompt, content: "Yarış ne kadar sürdü?" },
    { ...student, content: "Bir dakika." }], "oral", undefined, true);
  expect(await result.json()).not.toHaveProperty("pause");
  expect(h.model).toHaveBeenCalledOnce();
  expect(h.commit).toHaveBeenCalledOnce();
});

it("sesli soru-cevap bir soruyla başlar, öğretmenin aynı turda verdiği yanıtı göstermez", async () => {
  h.model.mockResolvedValueOnce({ ok: true, content: "**Bir yarım** kaç çeyrek eder? İki çeyrek eder." });
  expect(await (await submit([])).json()).toMatchObject({ reply: prompt.content, done: false });
  expect(h.model.mock.calls[0][0].turnLines.join(" ")).toContain("konudan tek bir kısa");
  const fallback = await (await submit([])).json();
  expect(fallback.reply).toMatch(/Kesirler.*\?$/);
  expect(fallback.reply).not.toContain("Bir örnek üzerinden");
});

it.each(["Tamam, devam et.", "DEVAM", "Peki, devam edelim!", "Atla", "Continue"])(
  "%s bekleyen soruyu puansız atlar, yeni soru için model veya kredi kullanmaz", async content => {
    const res = await submit([prompt, { role: "user", content }]);
    const data = await res.json();
    expect(data).toMatchObject({ skipped: true, creditsUsed: 0, done: false });
    expect(data.reply).not.toBe(prompt.content);
    expect(data.reply).toMatch(/Kesirler.*[?]$/u);
    expect(h.screen).toHaveBeenCalled();
    expect(h.reserve).not.toHaveBeenCalled();
    expect(h.model).not.toHaveBeenCalled();
    expect(h.commit).not.toHaveBeenCalled();
  },
);
it("açıklamadan sonra devam etmek soru atlamaz", async () => {
  expect(await (await submit([teacher, { role: "user", content: "Devam et" }])).json())
    .toMatchObject({ skipped: false, creditsUsed: 0 });
});
it.each(["Anladım.", "Soruyu tekrarla", "Tekrar sor"])(
  "yanıt olmayan %s için aynı soruyu döndürür, kredi veya model kullanmaz", async content => {
    const res = await submit([prompt, { role: "user", content }]);
    expect(await res.json()).toMatchObject({ reply: prompt.content, repeated: true, creditsUsed: 0 });
    expect(h.screen).toHaveBeenCalled();
    expect(h.reserve).not.toHaveBeenCalled();
    expect(h.model).not.toHaveBeenCalled();
    expect(h.commit).not.toHaveBeenCalled();
  },
);

it("ipucu isteğini öğretmen yanlışlıkla övse bile doğru saymaz, açık istek üzerine çözümü anlatır", async () => {
  h.model.mockResolvedValueOnce({ ok: true, content: "Doğru, iki çeyrek. Başka bir örnek?" });
  const hint = await (await submit([prompt, { role: "user", content: "İpucu ver." }])).json();
  expect(hint.reply).toBe(prompt.content);
  expect(h.model.mock.calls[0][0].turnLines.join(" ")).toContain("tek somut ipucu");
  h.model.mockResolvedValueOnce({ ok: true, content: "İki çeyrek bir yarım eder." });
  const explanation = await (await submit([prompt, { role: "user", content: "Bilmiyorum, sen anlat." }])).json();
  expect(explanation.reply).toBe("İki çeyrek bir yarım eder.");
});

it("gerçek bir yanıtta kısa geri bildirimi ve tek yeni soruyu tutar", async () => {
  h.model.mockResolvedValueOnce({ ok: true, content: "İki çeyrek bir yarım eder. Peki dört çeyrek? Yarım mı?" });
  const next = await (await submit([prompt, { role: "user", content: "İki çeyrek." }])).json();
  expect(next.reply).toBe("İki çeyrek bir yarım eder. Peki dört çeyrek?");
  expect(h.commit).toHaveBeenCalledTimes(1);
});

it("tekrar isteğinde aynı rezervasyon anahtarını kullanır, teyit edilemeyen iadeyi bildirmez", async () => {
  h.model.mockResolvedValueOnce({ ok: false, reasons: ["unavailable"] });
  h.refund.mockRejectedValueOnce(new Error("timeout"));
  const op = "33333333-3333-4333-8333-333333333333";
  const result = await submit([teacher,student],"qa",op);
  expect(await result.json()).toMatchObject({ settlement: "pending", refunded: false });
  await submit([teacher,student],"qa",op);
  const keys = h.reserve.mock.calls.map(args => args[3]);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
  expect(keys[0]).toContain(op);
});

it.each(["qa", "oral"])("%s hitaplı geçişleri, tekrarı ve molayı ücretlendirmez", async kind => {
  for (const [content, flag] of [
    ["Bilge, devam et.", "skipped"], ["Sürdür", "skipped"], ["Bilge, atla", "skipped"],
    ["Cevap vermeden devam et.", "skipped"], ["Şu soruyu geçelim", "skipped"],
    ["Bilge, biraz yavaş konuş", "repeated"], ["Soruyu daha yavaş okur mısın?", "repeated"],
    ["Soruyu tekrarlar mısın?", "repeated"], ["Hocam, soruyu bir daha sorar mısın?", "repeated"],
    ["Bilge, lütfen dur.", "pause"],
  ]) {
    const result = await submit([prompt, { ...student, content }], kind);
    expect(await result.json(), content).toMatchObject({ [flag]: true, creditsUsed: 0, done: false });
  }
  const ready = await submit([prompt, { ...student, content: "Tamamdır, hazırım." }], kind, undefined, true);
  expect(await ready.json()).toMatchObject({ resumed: true, creditsUsed: 0, done: false });
  const resumed = await submit([prompt, { ...student, content: "Bilge, devam et." }], kind, undefined, true);
  expect(await resumed.json()).toMatchObject({ resumed: true, creditsUsed: 0, done: false });
  expect(h.reserve).not.toHaveBeenCalled();
  expect(h.model).not.toHaveBeenCalled();
  expect(h.commit).not.toHaveBeenCalled();
});

it("sözlüde atlama ve tekrarla sınav erken bitmez, dördüncü gerçek yanıtta biter", async () => {
  const history = ["Bilge, atla", "İki çeyrek.", "Soruyu tekrarlar mısın?", "Dört çeyrek.", "Bir yarım."].flatMap(
    content => [prompt, { ...student, content }],
  );
  expect(await (await submit(history, "oral")).json()).toMatchObject({ done: false });
  expect(await (await submit([...history, prompt, { ...student, content: "Sekiz çeyrek." }], "oral")).json())
    .toMatchObject({ done: true });
  expect(h.reserve).toHaveBeenCalledTimes(2);
});

it.each(["qa", "oral"])("%s · kibar geçiş, tekrar ve durdurma komutları model veya kredi istemez", async kind => {
  for (const [content, flag] of [
    ["Bilge, soruyu bir daha okur musun?", "repeated"],
    ["Bilmiyorum, başka soruya geçelim.", "skipped"],
    ["Bu soruyu geçebilir miyiz?", "skipped"],
    ["Başka bir soru sorar mısın?", "skipped"],
    ["Bilge bir dakika durur musun?", "pause"],
    ["Biraz düşünmek istiyorum.", "pause"],
    ["Son soruyu tekrar söyler misin?", "repeated"],
    ["Vazgeçtim, soruyu atla.", "skipped"],
    ["Devam etme", "pause"],
  ]) {
    const data = await (await submit([prompt, { ...student, content }], kind)).json();
    expect(data, content).toMatchObject({ [flag]: true, creditsUsed: 0, done: false });
    if (flag === "repeated") expect(data.reply).toBe(prompt.content);
  }
  expect(h.model).not.toHaveBeenCalled();
  expect(h.reserve).not.toHaveBeenCalled();
  expect(h.commit).not.toHaveBeenCalled();
});

it("sözlüde üç yanıttan sonraki yardım isteği dördüncü cevap olamaz", async () => {
  const history = ["İki.", "Dört.", "Bir yarım."].flatMap(content => [prompt, { ...student, content }]);
  for (const content of ["Bilge, cevap ne?", "Cevabı söyleyebilir misin?", "Bilmiyorum ki.", "Hiçbir fikrim yok."]) {
    const res = await submit([...history, prompt, { ...student, content }], "oral");
    expect(await res.json(), content).toMatchObject({ done: false });
  }
  expect(h.model.mock.calls[2][0].turnLines.join(" ")).toContain("tek somut ipucu");
});

it.each(["Test istemiyorum", "Sadece dinlemek istiyorum", "Emin değilim."])(
  "K013 • %s yanıt veya yeni bir soru değildir", async content => {
    const res = await submit([prompt, { role: "user", content }]);
    expect(await res.json()).toMatchObject({ pause: true, creditsUsed: 0 });
    expect(h.reserve).not.toHaveBeenCalled();
    expect(h.model).not.toHaveBeenCalled();
    expect(h.commit).not.toHaveBeenCalled();
  },
);

import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/learning/exam-prep/coach/route";

const h = vi.hoisted(() => ({
  model: vi.fn(), commit: vi.fn(), refund: vi.fn(), screen: vi.fn(),
  prepId: "11111111-1111-4111-8111-111111111111", nodeId: "22222222-2222-4222-8222-222222222222",
}));
vi.mock("@/lib/api/guards", () => ({
  withUser: async () => ({ ok: true, ctx: { userId: "student", service: { from: () => ({
    select() { return this; }, eq() { return this; },
    maybeSingle: async () => ({ data: { id: h.prepId, title: "Ders", exam_type: "test" } }),
  }) } } }),
  errorResponse: (status: number, code: string) => Response.json({ code }, { status }),
}));
vi.mock("@/lib/credits/service", () => ({ commitCredits: h.commit, refundCredits: h.refund }));
vi.mock("@/lib/ai/generate", () => ({ generateJson: h.model, isPremiumUser: async () => false }));
vi.mock("@/lib/ai/student-input-guard", () => ({ screenStudentInput: h.screen }));
vi.mock("@/lib/learning/prep-chat-grounding", () => ({ loadPrepChatGrounding: async () => null }));
vi.mock("@/lib/learning/teacher-brain", () => ({ teacherPersona: () => "Öğretmen" }));
vi.mock("@/lib/learning/tutor-style", () => ({ TUTOR_ANSWER_DISCIPLINE: "Ders" }));
vi.mock("@/lib/learning/tutor-answer", () => ({ answerFirstLine: () => "Öğrenci" }));
vi.mock("@/lib/learning/coach-sources", () => ({
  COACH_SOURCE_RULE: "Kaynak", COACH_TEACHING_RULE: "Öğret", coachSourceBlock: () => "",
}));
vi.mock("@/lib/learning/teaching-rubric", () => ({ SOURCE_NUMBER_PRIORITY: "Kaynak" }));
vi.mock("@/lib/companion/today-mood", () => ({ loadTodayMood: async () => null }));
vi.mock("@/lib/companion/daily-mood", () => ({ dailyMoodFromStored: () => null, dailyMoodPromptLine: () => "" }));
vi.mock("@/lib/teacher/characters", () => ({ characterShortLine: () => "", teacherCharacterFromMetadata: () => "" }));

const message = (content: string, role = "user") => ({ role, content });
const post = (messages: ReturnType<typeof message>[], signal?: AbortSignal) => POST(new Request("https://local.test/", {
  method: "POST", signal, body: JSON.stringify({ prepId: h.prepId, nodeId: h.nodeId,
    requestId: "33333333-3333-4333-8333-333333333333", messages, itemText: "Sayıları karşılaştır." }),
}));
const answer = { ok: true, data: { reply: "Önce sayıları sırala." }, reservationId: "r1" };

beforeEach(() => {
  vi.clearAllMocks();
  h.screen.mockResolvedValue({ blocked: false });
  h.model.mockResolvedValue(answer);
});

it("boş, bayat veya fazla uzun bir isteği ücretlendirmez", async () => {
  for (const m of [[], [message("  ")], [message("Sor"), message("Yanıt", "assistant")], [message("a".repeat(2001))]]) {
    expect((await post(m)).status).toBe(400);
  }
  expect(h.model).not.toHaveBeenCalled();
});

it("uzun öğretmen yanıtından sonra ipucunu algılar, aynen tekrarda aynı işlem anahtarını kullanır", async () => {
  const messages = [message("a".repeat(2200), "assistant"), message("Bir ipucu.")];
  for (const thread of [messages, messages, [message("Örnekle anlat")]]) expect((await post(thread)).status).toBe(200);
  const [first, second, other] = h.model.mock.calls.map(call => call[0]);
  expect(first.userPrompt).toContain("tek somut ipucu");
  expect(first.idempotencyKey).toMatch(/^coach:/);
  expect(second.idempotencyKey).toBe(first.idempotencyKey);
  expect(other.idempotencyKey).not.toBe(first.idempotencyKey);
  expect(first.parse({ reply: "          " })).toBeNull();
  expect(h.commit).toHaveBeenCalledWith(expect.anything(), "r1");
});

it("önce koruyucu denetim yapar, bekleme isteğini derse veya krediye dönüştürmez", async () => {
  h.screen.mockResolvedValueOnce({ blocked: true, action: "support", markdown: "Destek." });
  expect(await (await post([message("Dur.")])).json()).toMatchObject({ safety: "support", creditsUsed: 0 });
  expect(await (await post([message("Dur.")])).json()).toMatchObject({ creditsUsed: 0 });
  expect(h.model).not.toHaveBeenCalled();
});

it("üretim sırasında iptal edilirse ayırmayı geri bırakır", async () => {
  const abort = new AbortController();
  h.model.mockImplementationOnce(async () => { abort.abort(); return answer; });
  expect((await post([message("Bir ipucu ver")], abort.signal)).status).toBe(499);
  expect(h.refund).toHaveBeenCalledWith(expect.anything(), "r1");
  expect(h.commit).not.toHaveBeenCalled();
});

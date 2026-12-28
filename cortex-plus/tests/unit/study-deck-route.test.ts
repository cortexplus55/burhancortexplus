// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/tutor/study-deck/route";

const h = vi.hoisted(() => ({ guard: vi.fn(), screen: vi.fn(), generate: vi.fn() }));
vi.mock("@/lib/api/guards", () => ({
  withUser: h.guard,
  errorResponse: (status: number, code: string, extra = {}) => Response.json({ code, ...extra }, { status }),
}));
vi.mock("@/lib/ai/moderation", () => ({ moderate: h.screen }));
vi.mock("@/lib/tutor/create-deck", () => ({ createTeacherDeck: h.generate }));

const service = { name: "test-service" };
const operationId = "d2a37493-e12d-46c2-b709-f99e3ca74ac5";
const input = { operationId, message: "Mitoz hakkında 5 tane kart hazırla", history: [] };
const deck = {
  kind: "flashcards", topic: "Mitoz", setId: "set-1", credits: 3,
  cards: Array.from({ length: 5 }, (_, index) => ({ front: `Soru ${index}`, back: `Cevap ${index}` })),
};
const user = (text: string) => ({ role: "user", text });
const teacher = (text: string) => ({ role: "assistant", text });
function request(body: unknown = input, signal?: AbortSignal) {
  return new Request("https://example.invalid/api/tutor/study-deck", {
    method: "POST", headers: { "Content-Type": "application/json" }, signal,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  h.guard.mockResolvedValue({ ok: true, ctx: { userId: "student", service } });
  h.screen.mockResolvedValue({ action: "allow", categories: [] });
  h.generate.mockResolvedValue({ ok: true, deck });
});

it.each([401, 429])("oturum veya hız sınırı reddini (%i) gövdeyi okumadan iletir", async (status) => {
  const response = Response.json({ code: "denied" }, { status });
  h.guard.mockResolvedValueOnce({ ok: false, response });
  const req = request("{");
  expect(await POST(req)).toBe(response);
  expect(req.bodyUsed).toBe(false);
  expect(h.guard).toHaveBeenCalledWith(req, { scope: "tutor-study-deck", limit: 8, trackSharing: true });
  expect(h.screen).not.toHaveBeenCalled();
  expect(h.generate).not.toHaveBeenCalled();
});

it("bozuk gövdeyi, sahte kullanıcıyı, istemcinin fiyatını ve sınırı aşan geçmişi reddeder", async () => {
  for (const body of [
    "{", null, { ...input, operationId: "bad" }, { ...input, message: " " }, { ...input, message: "x".repeat(481) },
    { ...input, userId: "another" }, { ...input, credits: 0 }, { ...input, kind: "true_false" }, { ...input, count: 20 },
    { ...input, history: [user("x".repeat(1001))] }, { ...input, history: Array(9).fill(user("Konu")) },
    { ...input, history: [{ role: "system", text: "Konu" }] },
    { ...input, history: [{ ...teacher("Mitoz"), documentId: "other" }] },
  ]) {
    const response = await POST(request(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "invalid_input" });
  }
  expect(h.screen).not.toHaveBeenCalled();
  expect(h.generate).not.toHaveBeenCalled();
});

it("belirsiz istek, geçersiz adet veya konusuz konuşma için üretime başlamaz", async () => {
  for (const [message, code] of [
    ["Hazırlama, vazgeçtim.", "invalid_deck_command"],
    ["Mitozdan 4 ya da 5 kart hazırla", "invalid_deck_command"],
    ["Mitozdan 26 kart oluştur", "invalid_deck_count"],
    ["Bana üç kart hazırla", "invalid_deck_count"],
    ["Bu konudan yirmi bir doğru yanlış sorusu hazırla", "invalid_deck_count"],
    ["Bu konudan beş tane kart oluştur", "missing_deck_topic"],
  ]) {
    const response = await POST(request({ ...input, message, history: [user("Merhaba"), teacher("Seni dinliyorum.")] }));
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code });
  }
  expect(h.screen).not.toHaveBeenCalled();
  expect(h.generate).not.toHaveBeenCalled();
});

it.each(["block", "support"])("denetim %s döndürürse öğrenciye açıklama verir ve üretmez", async (action) => {
  h.screen.mockResolvedValueOnce({ action, message: "Destek mesajı", categories: [] });
  const response = await POST(request());
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({ code: "deck_blocked", detail: "Destek mesajı" });
  expect(h.generate).not.toHaveBeenCalled();
});

it("denetim hatası ve denetim sırasında iptal üretime ulaşmaz", async () => {
  h.screen.mockRejectedValueOnce(new Error("screen unavailable"));
  const unavailable = await POST(request());
  expect(unavailable.status).toBe(503);
  expect(await unavailable.json()).toMatchObject({ code: "screening_unavailable" });
  const abort = new AbortController();
  h.screen.mockImplementationOnce(async () => { abort.abort(); return { action: "allow", categories: [] }; });
  const cancelled = await POST(request(input, abort.signal));
  expect(cancelled.status).toBe(409);
  expect(await cancelled.json()).toMatchObject({ code: "cancelled" });
  expect(h.generate).not.toHaveBeenCalled();
});

it.each([0, 3])("açık konuda eski konuşmayı dışarıda tutar, sunucudaki %i kredi sonucunu döndürür", async (credits) => {
  const req = request({ ...input, history: [user("Basınç nedir?"), teacher("Basınç birim alana etki eden kuvvettir.")] });
  h.generate.mockResolvedValueOnce({ ok: true, deck: { ...deck, credits } });
  const response = await POST(req);
  expect(h.screen.mock.calls[0]?.[0]).toMatchObject({ text: input.message + "\nMitoz\n" });
  expect(h.generate).toHaveBeenCalledOnce();
  expect(h.generate).toHaveBeenCalledWith(service, {
    userId: "student", operationId, topic: "Mitoz", context: "", count: 5, kind: "flashcards", signal: req.signal,
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(response.headers.get("X-Credits-Used")).toBe(String(credits));
  expect(await response.json()).toEqual({ ...deck, credits });
});

it("son dersin bağlamını denetler, önceki konuyu ve üretim komutlarını ayırır", async () => {
  const message = "Bu konudan doğru yanlış olarak 5 tane kart oluştur";
  const topic = "Mitoz nedir?";
  const explanation = "Mitozda bölünme sonunda iki yavru hücre oluşur.";
  const history = [user("Basınç nedir?"), user(topic), teacher(explanation), user("Bana 5 kart hazırla")];
  const context = topic + "\n" + explanation;
  const response = await POST(request({ ...input, message, history }));
  expect(response.status).toBe(200);
  expect(h.screen.mock.calls[0]?.[0]).toMatchObject({ text: [message, topic, context].join("\n") });
  expect(h.generate.mock.calls[0]?.[1]).toMatchObject({ kind: "true_false", count: 5, topic, context });
});

it("kredi yetersizliğini ve hâlen işlenen isteği ücret başlığı eklemeden iletir", async () => {
  const extra = { required: 3, available: 1, deficit: 2 };
  h.generate.mockResolvedValueOnce({ ok: false, status: 402, error: "INSUFFICIENT_CREDITS", extra });
  const short = await POST(request());
  expect(short.status).toBe(402);
  expect(short.headers.has("X-Credits-Used")).toBe(false);
  expect(await short.json()).toMatchObject({ code: "INSUFFICIENT_CREDITS", ...extra });
  h.generate.mockResolvedValueOnce({ ok: false, status: 409, error: "operation_in_progress" });
  const busy = await POST(request());
  expect(busy.status).toBe(409);
  expect(busy.headers.has("X-Credits-Used")).toBe(false);
  expect(await busy.json()).toMatchObject({ code: "operation_in_progress" });
  expect(h.generate).toHaveBeenCalledTimes(2);
});

it("K066 · yalnız geçerli onay tutarını tarife karşılaştırmasına iletir", async () => {
  for (const approvedCredits of [-1, 1.5, "3", null]) {
    expect((await POST(request({ ...input, approvedCredits }))).status).toBe(400);
  }
  expect(h.screen).not.toHaveBeenCalled();
  expect(h.generate).not.toHaveBeenCalled();
  h.generate.mockResolvedValueOnce({ ok: false, status: 409, error: "price_changed" });
  const response = await POST(request({ ...input, approvedCredits: 2 }));
  expect(h.generate.mock.calls[0]?.[1]).toMatchObject({ approvedCredits: 2, kind: "flashcards", count: 5 });
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ code: "price_changed" });
  expect(response.headers.has("X-Credits-Used")).toBe(false);
});

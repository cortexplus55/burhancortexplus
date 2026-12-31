import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

/*
  Merkezi Kredi (3 Aralık 2026): Soru Çöz soru başına 2 Kredi. Çok sorulu fotoğrafta KREDİ DÜŞMEDEN ÖNCE soru sayısı ve
  toplam kredi gösterilir (kredisiz sayım), onaydan sonra tek istekte toplam kesinti (soru başına anahtar), sorular sırayla
  çözülür, çözülemeyen sorunun kredisi iade edilir. Ders bağımsız: sahte görsel, sahte model, sahte cüzdan.

  Sahte cüzdan SQL'in `deduct_user_credits` / `refund_user_credits` davranışını taklit eder: aynı anahtar ikinci kez
  kesmez, bakiye yetmezse kesmez (eksiye düşmez), iade aynı anahtarı bir kez geri verir. Model çağrısı, ağ ve canlı
  veritabanı yok.
*/

vi.mock("server-only", () => ({}));

const holder = vi.hoisted(() => ({ service: null as unknown, reply: (_system: string): unknown => ({}) }));

vi.mock("@/lib/api/guards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/guards")>()),
  withUser: vi.fn(async () => ({ ok: true, ctx: { userId: "u-1", service: holder.service, email: null, isAdmin: false, supabase: {} } })),
}));
vi.mock("@/lib/ai/moderation", () => ({ moderate: vi.fn(async () => ({ action: "allow", categories: [] })) }));
vi.mock("@/lib/abuse/record", () => ({ recordAbuse: vi.fn() }));
vi.mock("@/lib/solve/solve-document-image", () => ({
  solveUploadDataUrl: vi.fn(async () => "data:image/jpeg;base64,AAAA"),
  loadSolveDocumentImage: vi.fn(async () => ({ ok: true, dataUrl: "data:image/jpeg;base64,AAAA" })),
}));
const modelCalls = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/ai/openai-client", () => ({
  openaiClient: () => ({
    chat: {
      completions: {
        create: vi.fn(async (body: { messages: { content: unknown }[] }) => {
          const system = String(body.messages[0]?.content ?? "");
          modelCalls.push(system);
          return { choices: [{ message: { content: JSON.stringify(holder.reply(system)) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } };
        }),
      },
    },
  }),
}));
vi.mock("@/lib/learning/fast-access", () => ({ fastAllowedFor: vi.fn(async () => false) }));
vi.mock("@/lib/billing/entitlements", () => ({ isPremiumUser: vi.fn(async () => false) }));
vi.mock("@/lib/learning/student-pedagogy", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/learning/student-pedagogy")>()),
  studentPedagogyBlock: vi.fn(async () => ""),
}));
vi.mock("@/lib/ai/generation-slots", () => ({ withGenerationSlot: async (_kind: string, run: () => Promise<void>) => run() }));
vi.mock("@/lib/auth/session-context", () => ({ invalidateSessionUserContext: vi.fn(async () => undefined) }));
vi.mock("@/lib/billing/spend-breaker", () => ({ SPEND_CAP_CODE: "spend_cap_free", spendBreakerBlocks: vi.fn(async () => false) }));
vi.mock("@/lib/billing/photo-abuse-guard", () => ({
  PHOTO_ABUSE_CODE: "free_photo_abuse_limit",
  PHOTO_ABUSE_MESSAGE: "x",
  photoAbuseBlocked: vi.fn(async () => false),
  recordUnreadablePhoto: vi.fn(async () => undefined),
}));
const recordUsage = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/lib/credits/service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/credits/service")>()),
  recordUsage,
}));

const { POST: detectPOST } = await import("@/app/api/ai/solve/detect/route");
const { POST: confirmPOST } = await import("@/app/api/ai/solve/confirm/route");
const { POST: releasePOST } = await import("@/app/api/ai/solve/release/route");
const { runSolve } = await import("@/lib/solve/solve-run");
const { questionChargeKey, cleanQuestionNumbers, resetSolveStartMarksForTests } = await import("@/lib/solve/solve-batch");
const { parseDetection } = await import("@/lib/solve/question-detect");
const { namedQuestionNumber, questionSolveCredits, solveAllLabel, solveOneLabel } = await import("@/lib/solve/multi-question");

type RpcCall = { fn: string; args: Record<string, unknown> };

/** `deduct_user_credits` / `refund_user_credits` / rezervasyon RPC'lerinin sahte cüzdanı. */
function wallet(start: number) {
  const state = { balance: start, debits: new Map<string, number>(), refunds: new Set<string>(), calls: [] as RpcCall[] };
  const service = {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      state.calls.push({ fn, args });
      if (fn === "deduct_user_credits") {
        const key = String(args.p_idempotency_key);
        const amount = Number(args.p_amount);
        if (state.debits.has(key)) {
          return { data: { ok: true, already_processed: true, charged: 0, deducted_from_period: 0, deducted_from_bonus: 0, balance: state.balance }, error: null };
        }
        if (state.balance < amount) {
          return { data: { ok: false, error: "INSUFFICIENT_CREDITS", required: amount, available: state.balance, deficit: amount - state.balance }, error: null };
        }
        state.balance -= amount;
        state.debits.set(key, amount);
        return { data: { ok: true, already_processed: false, charged: amount, deducted_from_period: amount, deducted_from_bonus: 0, balance: state.balance }, error: null };
      }
      if (fn === "refund_user_credits") {
        const key = String(args.p_original_idempotency_key);
        const amount = state.debits.get(key);
        if (amount === undefined) return { data: { ok: false, error: "ORIGINAL_NOT_FOUND", refunded: 0 }, error: null };
        if (state.refunds.has(key)) return { data: { ok: true, already_processed: true, refunded: 0 }, error: null };
        state.refunds.add(key);
        state.balance += amount;
        return { data: { ok: true, refunded: amount }, error: null };
      }
      if (fn === "credit_reserve_amount") {
        const amount = Number(args.p_amount);
        if (state.balance < amount) return { data: null, error: { message: `insufficient_credits:${amount}:${state.balance}` } };
        state.balance -= amount;
        state.debits.set(String(args.p_idempotency_key), amount);
        return { data: "res-1", error: null };
      }
      if (fn === "credit_claim_operation") return { data: { state: "claimed", amount: 2 }, error: null };
      if (fn === "credit_commit") return { data: null, error: null };
      if (fn === "credit_refund") {
        state.balance += 2;
        return { data: null, error: null };
      }
      return { data: null, error: { message: `unexpected:${fn}` } };
    }),
    from: (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        in: async (_column: string, keys: string[]) => {
          if (table !== "credit_ledger") return { data: [], error: null };
          const rows = keys
            .filter((key) => (key.startsWith("refund:") ? state.refunds.has(key.slice(7)) : state.debits.has(key)))
            .map((key) => ({ idempotency_key: key }));
          return { data: rows, error: null };
        },
      };
      return chain;
    },
  };
  holder.service = service;
  return { service, state };
}

const charged = (state: ReturnType<typeof wallet>["state"]) => state.calls.filter((call) => call.fn === "deduct_user_credits" || call.fn === "credit_reserve_amount");

function photoForm(): FormData {
  const form = new FormData();
  form.append("file", new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], "sayfa.jpg", { type: "image/jpeg" }));
  return form;
}

const post = (url: string, body: unknown) =>
  new Request(`http://localhost${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const SOLUTION = {
  readable: true,
  subject: "Matematik",
  question: "3x + 5 = 26 ise x kaçtır?",
  options: [],
  kind: "open",
  intro: "",
  given: [],
  asked: "x",
  steps: [{ title: "Denklem", math: "3x = 21", say: "5'i karşıya at." }],
  answer: { value: "7", text: "x = 7" },
  optionsWhy: [],
  trap: "",
  tip: "",
  check: "",
};

beforeEach(() => {
  modelCalls.length = 0;
  recordUsage.mockClear();
  resetSolveStartMarksForTests();
  holder.reply = (system) => (system.includes("Bu bir sayım isteğidir") ? { readable: true, questions: ["1", "2"] } : SOLUTION);
});

describe("tarife ve etiketler (tek kaynak config.ts)", () => {
  it("soru başına 2 Kredi; düğmeler toplam krediyi söyler", () => {
    expect(questionSolveCredits(1)).toBe(2);
    expect(questionSolveCredits(2)).toBe(4);
    expect(solveAllLabel(2)).toBe("Hepsini çöz (4 Kredi)");
    expect(solveOneLabel("1")).toBe("Yalnız 1. soruyu çöz (2 Kredi)");
  });

  it("notta adıyla istenen soru sayılmaz; 'üç soruyu da çöz' bir sayıdır", () => {
    expect(namedQuestionNumber("3. soruyu çöz")).toBe("3");
    expect(namedQuestionNumber("12.soru")).toBe("12");
    expect(namedQuestionNumber("4 numaralı soru")).toBe("4");
    expect(namedQuestionNumber("soru 5")).toBe("5");
    expect(namedQuestionNumber("3 soruyu da çöz")).toBeNull();
    expect(namedQuestionNumber("")).toBeNull();
  });

  it("sayımın okunuşu: sırayla, yinelenen ve sayı olmayan atılır; hiç soru yoksa okunamadı", () => {
    expect(parseDetection({ readable: true, questions: ["1", "2. soru", "2", "x", "03"] })).toEqual({ readable: true, numbers: ["1", "2", "3"] });
    expect(parseDetection({ readable: false })).toEqual({ readable: false, numbers: [] });
    expect(parseDetection({ readable: true, questions: [] })).toEqual({ readable: false, numbers: [] });
    expect(parseDetection("bozuk")).toBeNull();
    expect(cleanQuestionNumbers(["1", 2, "2", "abc", "0", "100"])).toEqual(["1", "2"]);
  });
});

describe("2 sorulu fotoğraf: onay öncesi kesinti yok, onay sonrası 4 Kredi", () => {
  it("sayım kredisiz (kredi RPC'si hiç çağrılmaz), onay tek istekte 4 Kredi düşer", async () => {
    const { service, state } = wallet(10);
    const detected = await detectPOST(new Request("http://localhost/api/ai/solve/detect", { method: "POST", body: photoForm() }));
    expect(detected.status).toBe(200);
    expect(await detected.json()).toEqual({ state: "ready", numbers: ["1", "2"], count: 2, perQuestionCredits: 2, totalCredits: 4 });
    // Onaydan önce: hiçbir kredi çağrısı yok; sayımın gideri kullanım kaydına (öğrenciden 0 Kredi).
    expect(service.rpc).not.toHaveBeenCalled();
    expect(state.balance).toBe(10);
    expect(recordUsage).toHaveBeenCalledWith(service, expect.objectContaining({ actionCode: "SOLVE_DETECT", reservationId: null }));
    expect(modelCalls).toHaveLength(1);

    const confirmed = await confirmPOST(post("/api/ai/solve/confirm", { batchId: "batch-0001", questions: ["1", "2"], photo: true }));
    expect(confirmed.status).toBe(200);
    expect(await confirmed.json()).toMatchObject({ ok: true, charged: 4, perQuestion: 2, questions: ["1", "2"] });
    expect(state.balance).toBe(6);
    expect(charged(state).map((call) => [call.args.p_idempotency_key, call.args.p_amount])).toEqual([
      [questionChargeKey("u-1", "batch-0001", "1"), 2],
      [questionChargeKey("u-1", "batch-0001", "2"), 2],
    ]);

    // Çift tıklama: aynı onay ikinci kez kesmez.
    await confirmPOST(post("/api/ai/solve/confirm", { batchId: "batch-0001", questions: ["1", "2"], photo: true }));
    expect(state.balance).toBe(6);
  });

  it("kredi yetmezse 402 INSUFFICIENT_CREDITS (gereken, mevcut, eksik); hiçbir şey düşmez", async () => {
    const { state } = wallet(3);
    const response = await confirmPOST(post("/api/ai/solve/confirm", { batchId: "batch-0002", questions: ["1", "2"], photo: true }));
    expect(response.status).toBe(402);
    expect(await response.json()).toMatchObject({
      code: "INSUFFICIENT_CREDITS",
      required: 4,
      available: 3,
      deficit: 1,
      error: "Kredin yetmiyor: bunun için 4 Kredi gerekiyor, 3 Kredin var.",
    });
    // İlk soru düşmüştü; ya hepsi ya hiçbiri: iade edildi, bakiye aynı.
    expect(state.balance).toBe(3);
  });

  it("geçersiz gövde 400", async () => {
    wallet(10);
    expect((await confirmPOST(post("/api/ai/solve/confirm", { batchId: "x", questions: ["1"] }))).status).toBe(400);
    expect((await confirmPOST(post("/api/ai/solve/confirm", { batchId: "batch-0003", questions: [] }))).status).toBe(400);
  });
});

describe("onaylı soruların çözümü", () => {
  async function solveQuestion(n: string, batchId: string) {
    const events: { type: string; code?: string; status?: number }[] = [];
    await runSolve(
      {
        service: holder.service as never,
        userId: "u-1",
        idempotencyKey: `solve:u-1:op-${n}`,
        imageDataUrl: "data:image/jpeg;base64,AAAA",
        text: `${n}. soruyu çöz`,
        prepaid: { batchId, question: n },
      },
      (event) => events.push(event as never),
    );
    return events;
  }

  it("onayda düşen soru yeniden kesilmez; çözülemeyen sorunun kredisi iade edilir", async () => {
    const { state } = wallet(10);
    await confirmPOST(post("/api/ai/solve/confirm", { batchId: "batch-0004", questions: ["1", "2"], photo: true }));
    expect(state.balance).toBe(6);
    const first = await solveQuestion("1", "batch-0004");
    expect(first.some((event) => event.type === "solution")).toBe(true);
    // 2. soru okunamadı: yalnız onun 2 Kredisi geri döner.
    holder.reply = () => ({ readable: false });
    const second = await solveQuestion("2", "batch-0004");
    expect(second.find((event) => event.type === "error")).toMatchObject({ code: "unreadable", status: 422 });
    expect(charged(state)).toHaveLength(2);
    expect(state.refunds).toEqual(new Set([questionChargeKey("u-1", "batch-0004", "2")]));
    expect(state.balance).toBe(8);
    // İade edilmiş soru aynı anahtarla yeniden çözülmez.
    holder.reply = () => SOLUTION;
    const again = await solveQuestion("2", "batch-0004");
    expect(again.find((event) => event.type === "error")).toMatchObject({ code: "solve_question_settled", status: 409 });
    expect(state.balance).toBe(8);
  });

  it("durdurulan toplu çözüm: çözümü başlamamış sorunun kredisi iade, başlamış olanınki iade değil", async () => {
    const { state } = wallet(10);
    await confirmPOST(post("/api/ai/solve/confirm", { batchId: "batch-0005", questions: ["1", "2"], photo: true }));
    await solveQuestion("1", "batch-0005");
    const released = await releasePOST(post("/api/ai/solve/release", { batchId: "batch-0005", questions: ["1", "2"] }));
    expect(await released.json()).toEqual({ ok: true, released: ["2"] });
    expect(state.balance).toBe(8);
  });

  it("tek soru (onaysız): ayırma soru başına 2 Kredi, IMAGE_SOLUTION; çözüm gelince kesinleşir", async () => {
    const { state } = wallet(10);
    const events: { type: string }[] = [];
    await runSolve(
      { service: holder.service as never, userId: "u-1", idempotencyKey: "solve:u-1:single", imageDataUrl: "data:image/jpeg;base64,AAAA" },
      (event) => events.push(event as never),
    );
    expect(events.some((event) => event.type === "solution")).toBe(true);
    expect(charged(state)).toHaveLength(1);
    expect(charged(state)[0]!.args).toMatchObject({ p_action_code: "IMAGE_SOLUTION", p_amount: 2 });
    expect(state.calls.some((call) => call.fn === "credit_commit")).toBe(true);
    expect(state.balance).toBe(8);
  });
});

describe("sayım uçları", () => {
  it("sayım düşerse 'unknown' (istemci doğrudan çözer); kredi çağrısı yine yok", async () => {
    const { service } = wallet(10);
    holder.reply = () => "bozuk";
    const response = await detectPOST(new Request("http://localhost/api/ai/solve/detect", { method: "POST", body: photoForm() }));
    expect(await response.json()).toMatchObject({ state: "unknown", numbers: [], count: 0 });
    expect(service.rpc).not.toHaveBeenCalled();
  });

  it("fotoğrafsız istek 400", async () => {
    wallet(10);
    const response = await detectPOST(new Request("http://localhost/api/ai/solve/detect", { method: "POST", body: new FormData() }));
    expect(response.status).toBe(400);
  });
});

// NextResponse kullanılmıyor uyarısı olmasın (guards modülünün gerçek errorResponse'u NextResponse döner).
void NextResponse;

it("K045 · okuma önizlemesi yalnız tek, okunabilen soruya aittir", () => {
  const input = {readable:true, questions:[1], readback:"  AᵀA tersinir mi?  "};
  expect(parseDetection(input)?.readback).toBe("AᵀA tersinir mi?");
  expect(parseDetection({...input,readable:false})?.readback).toBeUndefined();
  expect(parseDetection({...input,questions:[1,2]})?.readback).toBeUndefined();
  expect(parseDetection({...input,readback:"a".repeat(1801)})?.readback).toBeUndefined();
});

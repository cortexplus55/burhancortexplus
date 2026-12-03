import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session-context", () => ({ invalidateSessionUserContext: vi.fn(async () => undefined) }));
vi.mock("@/lib/billing/spend-breaker", () => ({ SPEND_CAP_CODE: "spend_cap", spendBreakerBlocks: vi.fn(async () => false) }));
vi.mock("@/lib/billing/photo-abuse-guard", () => ({ PHOTO_ABUSE_CODE: "photo_abuse", photoAbuseBlocked: vi.fn(async () => false) }));

import {
  CREDIT_COSTS,
  DOCUMENT_MAX_PAGES,
  WELCOME_CTA,
  actionCreditCost,
  creditCostTable,
  documentUploadCost,
} from "@/lib/credits/config";
import { withCreditCharge, parseInsufficient } from "@/lib/credits/service";

/**
 * Merkezi kredi: tek kaynak tarife ve `withCreditCharge` kalıbı (ders bağımsız). SQL davranışı
 * `merkezi-kredi-sql.test.ts`'te gerçek göçle sınanır; burada çağrı sırası ve HTTP sonuçları.
 */
type Call = { fn: string; args: Record<string, unknown> };

function fakeService(responses: Record<string, (args: Record<string, unknown>) => { data: unknown; error: unknown }>) {
  const calls: Call[] = [];
  const service = {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      const handler = responses[fn];
      return handler ? handler(args) : { data: null, error: null };
    }),
  };
  return { service: service as never, calls };
}

describe("belge yükleme kademeleri", () => {
  it.each([
    [1, 2],
    [10, 2],
    [11, 5],
    [50, 5],
    [51, 10],
    [150, 10],
  ])("%i sayfa → %i Kredi", (pages, credits) => {
    expect(documentUploadCost(pages)).toMatchObject({ ok: true, credits });
  });

  it("151 sayfa kredi düşmeden reddedilir; boş belge de", () => {
    expect(documentUploadCost(DOCUMENT_MAX_PAGES + 1)).toMatchObject({ ok: false, error: "DOCUMENT_TOO_LARGE" });
    expect(documentUploadCost(0)).toMatchObject({ ok: false, error: "DOCUMENT_EMPTY" });
    expect(actionCreditCost("DOCUMENT_UPLOAD", 151)).toBeNull();
  });
});

describe("tarife tek kaynaktan", () => {
  it("spesifikasyondaki tutarlar", () => {
    expect(actionCreditCost("AI_CHAT_STANDARD")).toBe(1);
    expect(actionCreditCost("IMAGE_SOLUTION", 1)).toBe(2);
    expect(actionCreditCost("IMAGE_SOLUTION", 2)).toBe(4);
    expect(actionCreditCost("ROADMAP_CREATE")).toBe(2);
    expect(actionCreditCost("FLASHCARD_GENERATE")).toBe(3);
    expect(actionCreditCost("TRUE_FALSE_GENERATE")).toBe(3);
    expect(actionCreditCost("CRAM_SHEET_GENERATE")).toBe(3);
    expect(actionCreditCost("QUIZ_GENERATE")).toBe(4);
    expect(actionCreditCost("ORAL_EXAM_GENERATE")).toBe(4);
    expect(actionCreditCost("STUDY_PLAN_GENERATE")).toBe(5);
    expect(actionCreditCost("SKETCH_VIDEO_GENERATE")).toBe(8);
    expect(actionCreditCost("PRACTICE_EXAM_GENERATE")).toBe(12);
    expect(actionCreditCost("PODCAST_GENERATE")).toBe(15);
    expect(actionCreditCost("REALTIME_VOICE_MINUTE")).toBe(15);
    expect(actionCreditCost("VIDEO_GENERATE")).toBe(20);
    expect(CREDIT_COSTS.exam_radio + CREDIT_COSTS.reopen + CREDIT_COSTS.skip_step + CREDIT_COSTS.mood_checkin).toBe(0);
  });

  it("'Hangi özellik kaç kredi?' tablosu belge kademelerini taşır; öğrenci metni 'yapay zeka' / 'AI' demez", () => {
    const table = creditCostTable();
    expect(table.find((row) => row.key === "document_upload")?.credits).toBe("1–10 sayfa 2 · 11–50 sayfa 5 · 51–150 sayfa 10 Kredi");
    expect(table.find((row) => row.key === "live_voice_minute")?.credits).toBe("15 Kredi / dk");
    const text = [WELCOME_CTA, ...table.map((row) => `${row.label} ${row.credits}`)].join(" ");
    expect(text).not.toMatch(/yapay zek|\bAI\b/i);
    expect(WELCOME_CTA).toBe("25 Kredi Hediye · Hemen Başla");
  });
});

describe("withCreditCharge", () => {
  const userId = "11111111-1111-4111-8111-111111111111";

  it("içerik zaten varsa 0 Kredi: hiçbir kredi çağrısı yapılmaz", async () => {
    const { service, calls } = fakeService({});
    const result = await withCreditCharge({
      service,
      userId,
      actionCode: "QUIZ_GENERATE",
      idempotencyKey: "quiz:1",
      alreadyExistsCheck: async () => ({ id: "saved" }),
      execute: async () => ({ id: "new" }),
    });
    expect(result).toMatchObject({ ok: true, charged: 0, reused: true, value: { id: "saved" } });
    expect(calls).toHaveLength(0);
  });

  it("başarı: ayır → sahiplen → üret → kesinleştir", async () => {
    const { service, calls } = fakeService({
      credit_reserve_amount: () => ({ data: "res-1", error: null }),
      credit_claim_operation: () => ({ data: { state: "claimed", amount: 4 }, error: null }),
    });
    const result = await withCreditCharge({
      service,
      userId,
      actionCode: "QUIZ_GENERATE",
      idempotencyKey: "quiz:2",
      execute: async () => "ok",
    });
    expect(result).toMatchObject({ ok: true, charged: 4, reused: false, value: "ok" });
    expect(calls.map((call) => call.fn)).toEqual(["credit_reserve_amount", "credit_claim_operation", "credit_commit"]);
    expect(calls[0]!.args).toMatchObject({ p_amount: 4, p_action_code: "QUIZ_GENERATE", p_idempotency_key: "quiz:2" });
  });

  it("üretim hata fırlatırsa kesinti iade edilir ve hata yeniden fırlatılır", async () => {
    const { service, calls } = fakeService({
      credit_reserve_amount: () => ({ data: "res-2", error: null }),
      credit_claim_operation: () => ({ data: { state: "claimed", amount: 15 }, error: null }),
    });
    await expect(
      withCreditCharge({
        service,
        userId,
        actionCode: "PODCAST_GENERATE",
        idempotencyKey: "podcast:1",
        execute: async () => {
          throw new Error("timeout");
        },
      }),
    ).rejects.toThrow("timeout");
    expect(calls.map((call) => call.fn)).toEqual(["credit_reserve_amount", "credit_claim_operation", "credit_refund"]);
    expect(calls[2]!.args).toEqual({ p_reservation_id: "res-2" });
  });

  it("yetersiz bakiye: 402 INSUFFICIENT_CREDITS, gereken / mevcut / eksik; üretim çağrılmaz", async () => {
    const { service } = fakeService({
      credit_reserve_amount: () => ({ data: null, error: { message: "insufficient_credits:12:7" } }),
    });
    const execute = vi.fn(async () => "never");
    const result = await withCreditCharge({ service, userId, actionCode: "PRACTICE_EXAM_GENERATE", idempotencyKey: "exam:1", execute });
    expect(result).toEqual({ ok: false, status: 402, code: "INSUFFICIENT_CREDITS", required: 12, available: 7, deficit: 5 });
    expect(execute).not.toHaveBeenCalled();
    expect(parseInsufficient("insufficient_credits:4:9")).toEqual({ required: 4, available: 9, deficit: 0 });
  });

  it("150 sayfayı aşan belge: 422, kredi çağrısı yok", async () => {
    const { service, calls } = fakeService({});
    const result = await withCreditCharge({
      service,
      userId,
      actionCode: "DOCUMENT_UPLOAD",
      quantity: 151,
      idempotencyKey: "doc:1",
      execute: async () => "x",
    });
    expect(result).toEqual({ ok: false, status: 422, code: "document_too_large" });
    expect(calls).toHaveLength(0);
  });
});

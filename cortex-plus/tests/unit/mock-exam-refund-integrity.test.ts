import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeFakeDb } from "./helpers/fake-supabase";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runFallbackMockExam } from "@/lib/learning/mock-exam/fallback-exam";
import { pumpMockExamJob, retryGenerationJob } from "@/lib/learning/mock-exam-durable";

const credit = vi.hoisted(() => ({ reserveCredits: vi.fn(), refundCredits: vi.fn() }));
vi.mock("@/lib/credits/service", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/credits/service")>(), ...credit,
}));

function scenario(reservation: string | null = null) {
  return makeFakeDb({
    generation_jobs: [{
      id: "j", user_id: "u", prep_id: "p", kind: "mock_exam", state: "failed", spec: { prepId: "p" },
      progress: { items: [], refundPending: reservation !== null }, attempts: 1,
      charge_reservation_id: reservation, result_ref: null, lease_until: null, updated_at: "2026-01-01T00:00:00Z",
    }],
    credit_reservations: [{ id: "old", user_id: "u", status: "pending", amount: 5, ledger_key: "abc" }],
    credit_ledger: [],
  });
}

describe("deneme kredi güvenliği", () => {
  beforeEach(() => {
    credit.reserveCredits.mockReset().mockResolvedValue({ ok: true, reservationId: "new" });
    credit.refundCredits.mockReset().mockRejectedValue(new Error("response lost"));
  });

  it.each(["list", "resume"])("kayıt okunamazsa %s yolunda ikinci kâğıt ve ücret oluşturmaz", async (stage) => {
    const failed = { data: null, error: { code: "57014" } };
    const query = {
      select: () => query, eq: () => query, gte: () => query, order: () => query,
      limit: async () => stage === "list" ? failed : { data: [], error: null },
      maybeSingle: async () => failed,
      insert: vi.fn(),
    };
    const service = { from: () => query } as unknown as SupabaseClient;
    const result = await runFallbackMockExam({
      service, userId: "u", prepId: "p", isPremium: true,
      ...(stage === "resume" ? { resumeId: "existing", explicitRetry: true } : {}),
    });
    expect(result).toMatchObject({ ok: false, status: 503, error: "generation_failed" });
    expect(query.insert).not.toHaveBeenCalled();
    expect(credit.reserveCredits).not.toHaveBeenCalled();
  });

  it("iki eşzamanlı yeniden deneme yalnız bir kez kredi ayırır", async () => {
    const { client, db } = scenario();
    const requests = await Promise.all([retryGenerationJob(client, "u", "j"), retryGenerationJob(client, "u", "j")]);
    expect(requests.every(result => result.ok)).toBe(true);
    expect(credit.reserveCredits).toHaveBeenCalledTimes(1);
    expect(credit.reserveCredits).toHaveBeenCalledWith(client, "u", "PRACTICE_EXAM_GENERATE", "practice-exam:p:u:j:retry:1");
    expect(db.tables.generation_jobs[0]).toMatchObject({ state: "queued", lease_until: null, charge_reservation_id: "new" });
  });

  it("iade kaydı ve tutarı doğrulanana dek önceki kimliği saklar ve ikinci ücret almaz", async () => {
    const { client, db } = scenario("old");
    const retry = () => retryGenerationJob(client, "u", "j");
    expect(await retry()).toMatchObject({ ok: false, status: 409, error: "refund_pending" });
    db.tables.credit_reservations[0].status = "refunded";
    db.tables.credit_ledger.push({ user_id: "u", entry_type: "refund", idempotency_key: "refund:abc", delta: 4 });
    expect(await retry()).toMatchObject({ ok: false, error: "refund_pending" });
    expect(db.tables.generation_jobs[0]).toMatchObject({
      state: "failed", progress: { refundPending: true, refunded: false }, charge_reservation_id: "old",
    });
    expect(credit.reserveCredits).not.toHaveBeenCalled();
    db.tables.credit_ledger[0].delta = 5;
    expect(await retry()).toMatchObject({ ok: true });
    expect(credit.reserveCredits).toHaveBeenCalledTimes(1);
  });

  it("arkadaki iş doğrulama sonrasında iade bekliyor kaydını ek ücret almadan kapatır", async () => {
    const { client, db } = scenario("old");
    await pumpMockExamJob(client, "j");
    expect(db.tables.generation_jobs[0].charge_reservation_id).toBe("old");
    db.tables.credit_reservations[0].status = "refunded";
    db.tables.credit_ledger.push({ user_id: "u", entry_type: "refund", idempotency_key: "refund:abc", delta: 5 });
    await pumpMockExamJob(client, "j");
    await pumpMockExamJob(client, "j");
    expect(db.tables.generation_jobs[0]).toMatchObject({
      state: "failed", progress: { refundPending: false, refunded: true }, charge_reservation_id: null,
    });
    expect(credit.refundCredits).toHaveBeenCalledTimes(2);
    expect(credit.reserveCredits).not.toHaveBeenCalled();
  });

  it("sıfır tutarda iade yapıldı demez ve arka planda yeni ücret almaz", async () => {
    const { client, db } = scenario("old");
    db.tables.credit_reservations[0].amount = 0;
    await pumpMockExamJob(client, "j");
    expect(db.tables.generation_jobs[0]).toMatchObject({
      state: "failed", progress: { refundPending: false, refunded: false }, charge_reservation_id: null,
    });
    expect(credit.reserveCredits).not.toHaveBeenCalled();
  });

  it("başka öğrenci, farklı iş türü ve yayımlanmış sonuç için krediye dokunmaz", async () => {
    const { client, db } = scenario("old");
    expect(await retryGenerationJob(client, "other", "j")).toMatchObject({ ok: false, status: 404 });
    db.tables.generation_jobs[0].kind = "podcast";
    expect(await retryGenerationJob(client, "u", "j")).toMatchObject({ ok: false, status: 404 });
    Object.assign(db.tables.generation_jobs[0], { kind: "mock_exam", result_ref: "exam" });
    expect(await retryGenerationJob(client, "u", "j")).toMatchObject({ ok: false, status: 409 });
    expect(credit.refundCredits).not.toHaveBeenCalled();
    expect(credit.reserveCredits).not.toHaveBeenCalled();
  });
});

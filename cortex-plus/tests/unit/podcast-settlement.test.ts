import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refundCredits } from "@/lib/credits/service";
import { releasePodcastCredits } from "@/lib/learning/podcast-settlement";
import { makeFakeDb } from "./helpers/fake-supabase";
import { podcastFailureJob, podcastJobView, verifiedPodcastJobView, PODCAST_JOB_STALE_MS } from "@/lib/learning/podcast-job";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/credits/service", () => ({ refundCredits: vi.fn(async () => undefined) }));
vi.mock("@/lib/rate-limit", () => ({ redisPipeline: async () => null }));

function db(status: string, delta: number | null = 15, amount = 15) {
  const filters: Record<string, Record<string, string>> = {};
  const service = {
    from(table: string) {
      filters[table] = {};
      return {
        select() { return this; },
        eq(key: string, value: string) { filters[table][key] = value; return this; },
        async maybeSingle() {
          return { data: table === "credit_reservations"
            ? { status, amount, ledger_key: "entry" }
            : delta == null ? null : { delta } };
        },
      };
    },
  } as unknown as SupabaseClient;
  return { service, filters };
}

describe("Podcast kredi sonucu", () => {
  it("RPC yanıtı kaybolsa bile ilgili öğrencinin aynı tutardaki iade hareketini doğrular", async () => {
    vi.mocked(refundCredits).mockRejectedValueOnce(new Error("network"));
    const { service, filters } = db("refunded");
    expect(await releasePodcastCredits(service, "student", "res")).toBe("refunded");
    expect(filters).toEqual({
      credit_reservations: { user_id: "student", id: "res" },
      credit_ledger: { user_id: "student", entry_type: "refund", idempotency_key: "refund:entry" },
    });
  });

  it.each([["committed", 15], ["reserved", 15], ["refunded", 14], ["refunded", null]] as const)(
    "doğrulanmayan iade bekler (%s, %s)", async (status, delta) => {
      const { service } = db(status, delta);
      expect(await releasePodcastCredits(service, "student", "res")).toBe("pending");
    });

  it("ücretsiz işlerde iade iddiası oluşturmaz", async () => {
    const { service, filters } = db("refunded", null, 0);
    expect(await releasePodcastCredits(service, "student", null)).toBe("not_charged");
    expect(filters).toEqual({});
    expect(await releasePodcastCredits(service, "student", "res")).toBe("not_charged");
    expect(filters.credit_ledger).toBeUndefined();
  });

  it.each(["running", "failed"] as const)("aynı işin geç gelen iadesini yeni bir ödeme başlatmadan doğrular (%s)", async (status) => {
    const stored = {
      ...(status === "running" ? { status, startedAt: 0 } : podcastFailureJob(null, 0, 1)),
      creditAttempt: "attempt-1",
    };
    const { client, db } = makeFakeDb({
      credit_reservations: [{ id: "r", user_id: "u", amount: 15, status: "pending", ledger_key: "mk:episode" }],
      credit_ledger: [{
        user_id: "u", entry_type: "debit", action_code: "PODCAST_GENERATE",
        "metadata->>podcast_attempt": "attempt-1", reference_id: "r",
      }],
    });
    const check = (user = "u", job = stored) => verifiedPodcastJobView(client, user, job, PODCAST_JOB_STALE_MS);
    expect(await check()).toMatchObject({ status: "failed", refunded: false, settlement: "pending" });
    db.tables.credit_reservations[0].status = "refunded";
    expect(await check()).toMatchObject({ refunded: false, settlement: "pending" });
    db.tables.credit_ledger.push({ user_id: "u", entry_type: "refund", idempotency_key: "refund:mk:episode", delta: 15 });
    const verified = await check();
    expect(verified).toMatchObject({ refunded: true, settlement: "refunded" });
    expect(verified).not.toHaveProperty("creditAttempt");
    expect(await check("other")).toMatchObject({ refunded: false, settlement: "pending" });
    expect(await check("u", { ...stored, creditAttempt: "attempt-2" })).toMatchObject({ refunded: false, settlement: "pending" });
    expect(db.log.every(item => item.op === "select")).toBe(true);
  });

  it("kayıp yanıt, süresi dolan ve eski işlerin iadesini varsaymaz", () => {
    for (const job of [
      podcastFailureJob(null, 0, 1),
      podcastFailureJob({ code: "generation_busy" }, 0, 1),
      podcastJobView({ status: "failed", refunded: true, error: "generation_failed", startedAt: 0, finishedAt: 1 }),
      podcastJobView({ status: "running", startedAt: 0 }, PODCAST_JOB_STALE_MS),
    ]) expect(job).toMatchObject({ status: "failed", refunded: false, settlement: "pending" });
    expect(podcastFailureJob({ settlement: "refunded" }, 0, 1)).toMatchObject({ refunded: true });
    expect(podcastFailureJob({ settlement: "not_charged" }, 0, 1)).toMatchObject({ refunded: false });
  });
});

it("işlem geçmişi yeni rezervasyon ile iadesi doğrulanmamış eski işi ayırır", async () => {
  const { studentLedger } = await import("@/lib/credits/ledger-status");
  const debit = { id: "1", action_code: "PODCAST_GENERATE", idempotency_key: "k", entry_type: "debit",
    created_at: "2026-01-02T02:00:00Z", delta: -15 };
  const now = Date.parse(debit.created_at);
  const state = { ledger_key: "k", status: "pending" };
  const query = { select: () => query, eq: () => query, in: async () => ({ data: [state] }) };
  const service = { from: () => query } as unknown as SupabaseClient;
  expect((await studentLedger(service, "u", [debit], now))[0].label).toContain("Kredi ayrıldı");
  expect((await studentLedger(service, "u", [debit], now + 400_000))[0].label).toContain("İade doğrulanıyor");
  state.status = "refunded";
  expect((await studentLedger(service, "u", [debit], now))[0].label).toContain("İade doğrulanıyor");
  const refund = { ...debit, id: "2", entry_type: "refund", delta: 15, idempotency_key: "refund:k" };
  const confirmed = await studentLedger(service, "u", [refund, debit], now);
  expect(confirmed[0]).toMatchObject({ tone: "refund", delta: 15 });
  expect(confirmed[1].label).not.toContain("doğrulanıyor");
});

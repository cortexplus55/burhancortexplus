import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeFakeDb } from "./helpers/fake-supabase";
import {
  STALE_REFUND_ACTION_CODES,
  refundStalePendingReservations,
  resetStaleCleanupCooldownForTests,
} from "@/lib/credits/service";

function mockService(
  rows: Array<{ id: string; action_code: string; status?: string }>,
  userId = "u1",
  outcome: "refund" | "commit" | "lost_response" | "no_ledger" | "wrong_amount" | "wrong_user" | "zero" = "refund",
) {
  const { client: service, db } = makeFakeDb({
    credit_reservations: rows.map(row => ({
      ...row, user_id: userId, created_at: "2020-01-01T00:00:00Z",
      amount: outcome === "zero" ? 0 : 5, ledger_key: row.id,
    })),
    credit_ledger: [],
  });
  const state = {
    get inCodes() { return db.log[0]?.filters.find(key => key.startsWith("action_code in[")); },
    get statusEq() { return db.log[0]?.filters.find(key => key.startsWith("status=")); },
    rpcCalls: [] as string[],
  };
  const rpc = vi.fn(async (fn: string, args: { p_reservation_id: string }) => {
    const id = args.p_reservation_id;
    state.rpcCalls.push(`${fn}:${id}`);
    const row = db.tables.credit_reservations.find(item => item.id === id)!;
    row.status = outcome === "commit" ? "committed" : "refunded";
    if (row.status === "refunded" && outcome !== "no_ledger") db.tables.credit_ledger.push({
      user_id: outcome === "wrong_user" ? "other" : userId,
      idempotency_key: `refund:${id}`, entry_type: "refund",
      delta: outcome === "wrong_amount" ? 4 : row.amount,
    });
    if (outcome === "lost_response") throw new Error("network");
    return { error: null };
  });
  Object.assign(service, { rpc });
  return { service, state };
}

describe("refundStalePendingReservations — allowlist", () => {
  it.each([true, false, "unavailable"])("tahtada yalnız kilitli tutar denetiminin sonucu sayılır · %s", async outcome => {
    const { service } = mockService([{ id: "tahta", action_code: "BOARD_LESSON_GENERATE", status: "pending" }]);
    const rpc = vi.fn(async () => {
      if (outcome === "unavailable") throw new Error("missing function");
      return { data: outcome, error: null };
    });
    Object.assign(service, { rpc });
    expect(await refundStalePendingReservations(service, { force: true })).toBe(outcome === true ? 1 : 0);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("refund_stale_board_reservation", {
      p_user_id: "u1", p_reservation_id: "tahta",
    });
  });

  beforeEach(() => {
    resetStaleCleanupCooldownForTests();
  });

  it("DOCUMENT_PAGE_PROCESS allowlist'te yok", () => {
    expect(STALE_REFUND_ACTION_CODES).not.toContain("DOCUMENT_PAGE_PROCESS");
    expect(STALE_REFUND_ACTION_CODES).toContain("STUDY_PLAN_GENERATE");
    expect(STALE_REFUND_ACTION_CODES).toContain("QUIZ_GENERATE");
    expect(STALE_REFUND_ACTION_CODES).toContain("TRUE_FALSE_GENERATE");
    expect(STALE_REFUND_ACTION_CODES).toContain("AUDIO_SYNTHESIZE");
  });

  it("(a) bayat DOCUMENT_PAGE_PROCESS pending iade edilmez", async () => {
    const { service, state } = mockService([
      { id: "res-pdf", action_code: "DOCUMENT_PAGE_PROCESS", status: "pending" },
    ]);
    const n = await refundStalePendingReservations(service, {
      userId: "u1",
      force: true,
      olderThanMs: 1,
    });
    expect(state.inCodes).toBe(`action_code in[${STALE_REFUND_ACTION_CODES.length}]`);
    expect(n).toBe(0);
    expect(state.rpcCalls).toEqual([]);
  });

  it("(b) bayat allowlist tek-istek rezervasyonu iade edilir", async () => {
    const { service, state } = mockService([
      { id: "res-lesson", action_code: "STUDY_PLAN_GENERATE", status: "pending" },
    ]);
    const n = await refundStalePendingReservations(service, {
      userId: "u1",
      force: true,
      olderThanMs: 1,
    });
    expect(state.statusEq).toBe("status=pending");
    expect(state.inCodes).toBe(`action_code in[${STALE_REFUND_ACTION_CODES.length}]`);
    expect(n).toBe(1);
    expect(state.rpcCalls).toEqual(["credit_refund:res-lesson"]);
  });

  it.each(["commit", "zero", "no_ledger", "wrong_amount", "wrong_user", "lost_response"] as const)(
    "iade sayısını aynı cüzdan kaydıyla doğrular (%s)", async (outcome) => {
      const { service, state } = mockService([
        { id: "episode", action_code: "PODCAST_GENERATE", status: "pending" },
      ], "student", outcome);
      expect(await refundStalePendingReservations(service, { force: true })).toBe(outcome === "lost_response" ? 1 : 0);
      expect(state.rpcCalls).toEqual(["credit_refund:episode"]);
    },
  );

  it("(c) committed rezervasyonlara dokunulmaz", async () => {
    // Sorgu status=pending ile sınırlı; committed satır dönmez.
    const { service, state } = mockService([]);
    const n = await refundStalePendingReservations(service, {
      userId: "u1",
      force: true,
      olderThanMs: 1,
    });
    expect(state.statusEq).toBe("status=pending");
    expect(n).toBe(0);
    expect(state.rpcCalls).toEqual([]);
  });

  it("aynı kullanıcıda cooldown ikinci çağrıyı atlar", async () => {
    const { service, state } = mockService([
      { id: "res-1", action_code: "QUIZ_GENERATE", status: "pending" },
    ], "u-cool");
    expect(
      await refundStalePendingReservations(service, { userId: "u-cool", olderThanMs: 1 }),
    ).toBe(1);
    expect(
      await refundStalePendingReservations(service, { userId: "u-cool", olderThanMs: 1 }),
    ).toBe(0);
    expect(state.rpcCalls).toEqual(["credit_refund:res-1"]);
  });
});

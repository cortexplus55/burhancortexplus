import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runWithTeacherModel } from "@/lib/learning/teacher-engine-run";
import { creditTariff } from "@/lib/credits/tariff";
import { BOARD_ACTION_CODE } from "@/lib/board/copy";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ env: { OPENAI_API_KEY: "stub-no-network" } }));
vi.mock("@/lib/ai/generation-slots", () => ({ withGenerationSlot: (_: unknown, run: () => unknown) => run() }));
vi.mock("@/lib/ai/openai-client", () => ({ openaiClient: () => { throw Error("provider forbidden"); } }));
vi.mock("@/lib/credits/tariff", () => ({ creditTariff: vi.fn() }));
vi.mock("@/lib/credits/free-plan", () => ({ freePlanLocks: async () => false }));
vi.mock("@/lib/billing/spend-breaker", () => ({ spendBreakerBlocks: async () => false }));
vi.mock("@/lib/abuse/fail-closed", () => ({ failClosedBlocks: async () => false }));

describe("K066 · fotoğraftan tahtaya geçişte gösterilen tutar", () => {
  it.each(["PGRST202", "timeout"])("tahta ayırması %s dönerse eski ücret yoluna geçmez", async code => {
    vi.mocked(creditTariff).mockResolvedValueOnce("v1");
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code, message: "unavailable" } });
    const work = vi.fn();
    const userId = "11111111-1111-4111-8111-111111111111";
    const idempotencyKey = `board:${userId}:17373914-1d03-47ae-a781-66eaf89077e7`;
    const response = await runWithTeacherModel({ rpc } as unknown as SupabaseClient, {
      userId, actionCode: BOARD_ACTION_CODE, idempotencyKey,
      topic: "Bileşke", label: "teacher_board", approvedCredits: 5, work,
    });
    expect(response).toMatchObject({ ok: false, status: 409 });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("credit_reserve_board_v2", {
      p_user_id: userId, p_idempotency_key: idempotencyKey, p_amount: 5,
    });
    expect(work).not.toHaveBeenCalled();
  });
  it.each([["v2", 5], ["v1", 25], ["v1", 1]] as const)(
    "%s tarifesi ve %d onayı uyuşmazsa rezervasyon ve model çağrısı yok",
    async (tariff, approvedCredits) => {
      vi.mocked(creditTariff).mockResolvedValueOnce(tariff);
      const rpc = vi.fn(), from = vi.fn(), work = vi.fn();
      const result = await runWithTeacherModel({ rpc, from } as unknown as SupabaseClient, {
        userId: "synthetic", actionCode: BOARD_ACTION_CODE, idempotencyKey: "board:synthetic",
        topic: "Bileşke", label: "teacher_board", approvedCredits, work,
      });
      expect(result).toMatchObject({ ok: false, error: "price_changed", status: 409 });
      expect(rpc).not.toHaveBeenCalled();
      expect(from).not.toHaveBeenCalled();
      expect(work).not.toHaveBeenCalled();
    },
  );
});

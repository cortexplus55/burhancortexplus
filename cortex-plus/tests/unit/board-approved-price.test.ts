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

describe("K066 · fotoğraftan tahtaya geçişte gösterilen tutar", () => {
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

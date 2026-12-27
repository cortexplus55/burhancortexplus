import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refundCredits } from "@/lib/credits/service";
import { releasePodcastCredits } from "@/lib/learning/podcast-settlement";
import { podcastFailureJob, podcastJobView, PODCAST_JOB_STALE_MS } from "@/lib/learning/podcast-job";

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

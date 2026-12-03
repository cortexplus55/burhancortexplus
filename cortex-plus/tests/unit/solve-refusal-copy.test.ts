import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/billing/entitlements", () => ({ isPremiumUser: vi.fn(async () => false) }));
const reserveCredits = vi.fn();
vi.mock("@/lib/credits/service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/credits/service")>()),
  reserveCredits: (...args: unknown[]) => reserveCredits(...args),
}));

const { runSolve } = await import("@/lib/solve/solve-run");

/**
 * Soru çözücünün kredi reddi (Merkezi Kredi, 3 Aralık 2026): fotoğraf da yazılı soru da soru başına 2 Kredi
 * (`IMAGE_SOLUTION`, adet 1). Yetersiz kredide 402 `INSUFFICIENT_CREDITS` ve kesin rakam (gereken / mevcut / eksik);
 * ücretsiz sayaç ve "Plus'a geç, bekle" dili yok. Model çağrısı yapılmaz.
 */
async function refusalFor(kind: "photo" | "text") {
  reserveCredits.mockResolvedValueOnce({ ok: false, reason: "insufficient_credits", required: 2, available: 1, deficit: 1 });
  const events: { type: string; code?: string; message?: string; status?: number; required?: number; available?: number; deficit?: number }[] = [];
  await runSolve(
    {
      service: {} as never,
      userId: "user-1",
      idempotencyKey: "solve-1",
      ...(kind === "photo" ? { imageDataUrl: "data:image/png;base64,AAAA" } : { text: "2x + 3 = 7 ise x kaçtır?" }),
    },
    (event) => events.push(event as never),
  );
  return events;
}

describe("soru çözücünün kredi reddi", () => {
  it("fotoğraf ve yazılı soru: soru başına 2 Kredi; yetmezse 402 INSUFFICIENT_CREDITS, kesin rakam, çözüm başlamaz", async () => {
    for (const kind of ["photo", "text"] as const) {
      reserveCredits.mockClear();
      const [event, ...rest] = await refusalFor(kind);
      expect(rest, kind).toEqual([]);
      expect(reserveCredits).toHaveBeenCalledWith(expect.anything(), "user-1", "IMAGE_SOLUTION", "solve-1", 1, expect.anything());
      expect(event, kind).toMatchObject({ type: "error", code: "INSUFFICIENT_CREDITS", status: 402, required: 2, available: 1, deficit: 1 });
      expect(event.message, kind).toBe("Kredin yetmiyor: bunun için 2 Kredi gerekiyor, 1 Kredin var.");
      expect(event.message!.toLocaleLowerCase("tr"), kind).not.toMatch(/sınır yok|sınırsız|plus'a geç|yenilenir/);
    }
  });
});

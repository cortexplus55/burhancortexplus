import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: null as { id: string } | null,
  adminRow: null as { role: string } | null,
  rpc: vi.fn(),
}));

function chain(result: unknown) {
  const target: Record<string, unknown> = {};
  const proxy: unknown = new Proxy(target, {
    get: (_t, key) => (key === "maybeSingle" ? async () => result : () => proxy),
  });
  return proxy;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from: () => chain({ data: state.adminRow, error: null }),
    // 6 Kasım 2026: rol SQL `is_admin` / `is_founder` ile okunuyor.
    rpc: async (name: string) => ({ data: name === "is_admin" ? state.adminRow !== null : false, error: null }),
  }),
  createServiceClient: () => ({ rpc: state.rpc }),
}));
vi.mock("@/lib/audit", () => ({ auditLog: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/email/smtp", () => ({ verifySmtpConnection: vi.fn() }));
vi.mock("@/lib/payments/paytr", () => ({ requestPaytrRefund: vi.fn() }));

const { adjustCredits } = await import("@/app/admin/actions");

const target = "44444444-4444-4444-8444-444444444444";
const NOTE = "destek telafisi";
const REQ = "66666666-6666-4666-8666-666666666666";

beforeEach(() => {
  state.user = { id: "55555555-5555-4555-8555-555555555555" };
  state.adminRow = { role: "admin" };
  state.rpc.mockReset();
});

describe("adjustCredits", () => {
  it("yönetici olmayan çağıramaz: 403 ve veritabanına hiç gidilmez", async () => {
    state.adminRow = null;
    expect(await adjustCredits({ userId: target, delta: 5, reason: NOTE, requestId: REQ })).toEqual({
      ok: false,
      status: 403,
      error: "Yetkisiz işlem.",
    });
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("oturum yoksa da 403", async () => {
    state.user = null;
    const result = await adjustCredits({ userId: target, delta: 5, reason: NOTE, requestId: REQ });
    expect(result).toMatchObject({ ok: false, status: 403 });
    expect(state.rpc).not.toHaveBeenCalled();
  });

  // Merkezi Kredi (3 Aralık 2026): eklenen Ek Kredi'ye (grant_topup_credits), düşülen kesinti sırasıyla (deduct_user_credits).
  it("+5 Ek Kredi'ye gider ve yeni bakiyeyi söyler", async () => {
    state.rpc.mockResolvedValue({ data: { ok: true, balance: 8 }, error: null });
    const result = await adjustCredits({ userId: target, delta: 5, reason: NOTE, requestId: REQ });
    expect(state.rpc).toHaveBeenCalledWith(
      "grant_topup_credits",
      expect.objectContaining({ p_user_id: target, p_amount: 5, p_idempotency_key: `adm_${REQ}` }),
    );
    expect(result).toEqual({ ok: true, message: "Kredi eklendi. Yeni bakiye: 8." });
  });

  it("-3 kesinti olarak gider", async () => {
    state.rpc.mockResolvedValue({ data: { ok: true, balance: 0 }, error: null });
    const result = await adjustCredits({ userId: target, delta: -3, reason: NOTE, requestId: REQ });
    expect(state.rpc).toHaveBeenCalledWith(
      "deduct_user_credits",
      expect.objectContaining({ p_amount: 3, p_feature_key: "admin_adjustment" }),
    );
    expect(result).toEqual({ ok: true, message: "Kredi düşüldü. Yeni bakiye: 0." });
  });

  it("sıfırın altı anlamlı bir metinle reddedilir", async () => {
    state.rpc.mockResolvedValue({ data: { ok: false, error: "INSUFFICIENT_CREDITS" }, error: null });
    expect(await adjustCredits({ userId: target, delta: -99, reason: NOTE, requestId: REQ })).toEqual({
      ok: false,
      error: "Bakiye sıfırın altına inemez.",
    });
  });

  it("sıfır tutar veritabanına gitmeden reddedilir", async () => {
    expect(await adjustCredits({ userId: target, delta: 0, reason: NOTE, requestId: REQ })).toMatchObject({ ok: false });
    expect(state.rpc).not.toHaveBeenCalled();
  });

  // G2 (17 Aralık 2026): not zorunlu; anahtar istemcinin istek kimliği (Date.now() değil).
  it("notsuz ya da istek kimliksiz işlem veritabanına gitmeden reddedilir", async () => {
    expect(await adjustCredits({ userId: target, delta: 5, reason: "  ", requestId: REQ })).toMatchObject({ ok: false });
    expect(await adjustCredits({ userId: target, delta: 5, reason: NOTE, requestId: "x" })).toMatchObject({ ok: false });
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("aynı istek kimliği aynı anahtarı üretir (çift tıklama tek kredi)", async () => {
    state.rpc.mockResolvedValue({ data: { ok: true, balance: 8 }, error: null });
    await adjustCredits({ userId: target, delta: 5, reason: NOTE, requestId: REQ });
    await adjustCredits({ userId: target, delta: 5, reason: NOTE, requestId: REQ });
    const keys = state.rpc.mock.calls.map((call) => (call[1] as { p_idempotency_key: string }).p_idempotency_key);
    expect(new Set(keys).size).toBe(1);
  });
});

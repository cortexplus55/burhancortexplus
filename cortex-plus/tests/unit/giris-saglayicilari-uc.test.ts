import { afterEach, describe, expect, it, vi } from "vitest";

/*
  "Daha önce başka yöntemle kayıt oldum" ucu (10 Aralık 2026, G-1): oturum her durumda kapanır; boş hesap yalnız
  bütün koşullar tutuyorsa silinir.
*/

const state = vi.hoisted(() => ({
  user: null as null | Record<string, unknown>,
  counts: {} as Record<string, number | "error">,
  financial: false,
  purge: { ok: true } as { ok: true } | { ok: false; error: string },
}));
const signOut = vi.hoisted(() => vi.fn(async (_options?: unknown) => ({ error: null })));
const purgeUserData = vi.hoisted(() => vi.fn(async (_service: unknown, _id: string) => state.purge));
const auditLog = vi.hoisted(() => vi.fn(async (_service: unknown, _params: unknown) => undefined));

vi.mock("@/lib/api/guards", () => ({ guestLimit: async () => null }));
vi.mock("@/lib/audit", () => ({ auditLog }));
vi.mock("@/lib/privacy/account-deletion", () => ({
  hasFinancialRecords: async () => state.financial,
  purgeUserData,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }), signOut } }),
  createServiceClient: () => ({
    from(table: string) {
      const query = {
        select: () => query,
        eq: () => query,
        neq: () => query,
        then(resolve: (value: unknown) => void) {
          const value = state.counts[table];
          resolve(value === "error" ? { count: null, error: { message: "x" } } : { count: value ?? 0, error: null });
        },
      };
      return query;
    },
  }),
}));

import { POST } from "@/app/api/auth/new-account/discard/route";

const request = () => new Request("https://cortexplus.app/api/auth/new-account/discard", { method: "POST" });
const freshUser = () => ({
  id: "u3",
  email: "yeni@example.com",
  created_at: new Date(Date.now() - 60_000).toISOString(),
  app_metadata: { provider: "google" },
});

afterEach(() => {
  vi.clearAllMocks();
  state.user = null;
  state.counts = {};
  state.financial = false;
  state.purge = { ok: true };
});

describe("yeni hesabı bırak", () => {
  it("oturumsuz 401", async () => {
    const response = await POST(request());
    expect(response.status).toBe(401);
    expect(purgeUserData).not.toHaveBeenCalled();
  });

  it("boş ve yeni hesap: çıkış + silme + denetim kaydı (hesaba bağlanmadan)", async () => {
    state.user = freshUser();
    const response = await POST(request());
    expect(await response.json()).toEqual({ deleted: true });
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(purgeUserData).toHaveBeenCalledWith(expect.anything(), "u3");
    expect(auditLog).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: "auth.new_account_discarded", entityId: "u3" }));
    expect((auditLog.mock.calls[0]?.[1] as { actorId?: unknown }).actorId).toBeUndefined();
  });

  it("hazırlığı, ödemesi ya da onayı olan hesap silinmez; yalnız çıkış", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    for (const setup of [
      () => (state.counts = { exam_preps: 1 }),
      () => (state.counts = { consent_records: 1 }),
      () => (state.financial = true),
      () => (state.counts = { credit_ledger: 1 }),
      () => (state.counts = { exam_preps: "error" }),
      () => (state.user = { ...freshUser(), created_at: new Date(Date.now() - 16 * 60_000).toISOString() }),
    ]) {
      state.user = freshUser();
      state.counts = {};
      state.financial = false;
      setup();
      const response = await POST(request());
      expect(await response.json()).toEqual({ deleted: false });
      expect(signOut).toHaveBeenCalled();
    }
    expect(purgeUserData).not.toHaveBeenCalled();
  });
});

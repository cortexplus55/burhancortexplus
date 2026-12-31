import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  guard: vi.fn(), fresh: vi.fn(), claims: vi.fn(), user: vi.fn(), rpc: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: vi.fn() }) }));
vi.mock("@/lib/api/guards", () => ({
  withUser: mocks.guard, errorResponse: (status: number, error: string) => Response.json({ error }, { status }),
}));
vi.mock("@/lib/auth/account-security-server", () => ({ hasFreshAuth: mocks.fresh }));
vi.mock("@/lib/auth/account-reauth", () => ({ reauthMethodsFor: () => ({ password: true, code: true }) }));
import { GET, PATCH } from "@/app/api/auth/devices/route";

const userId = crypto.randomUUID();
const sessionId = crypto.randomUUID();
const handle = crypto.randomUUID();
const request = (action = "revoke", more = {}) => new Request("https://localhost/api/auth/devices", {
  method: "PATCH", body: JSON.stringify({ action, handle, ...more }),
});
beforeEach(() => {
  vi.clearAllMocks();
  mocks.guard.mockResolvedValue({ ok: true, ctx: {
    userId, supabase: { auth: { getClaims: mocks.claims, getUser: mocks.user } }, service: { rpc: mocks.rpc },
  } });
  mocks.claims.mockResolvedValue({ data: { claims: { sub: userId, session_id: sessionId } } });
  mocks.user.mockResolvedValue({ data: { user: { id: userId } } });
  mocks.fresh.mockReturnValue(false);
  mocks.rpc.mockResolvedValue({ data: true });
});

describe("Oturum yönetimi", () => {
  it("imzası doğrulanmış iddia aynı hesaba ait değilse listeyi ve değişikliği kapatır", async () => {
    mocks.claims.mockResolvedValue({ data: { claims: { sub: crypto.randomUUID(), session_id: sessionId } } });
    expect((await GET(request())).status).toBe(503);
    expect((await PATCH(request())).status).toBe(503);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("istemcinin verdiği oturum veya kullanıcı kimliğini kabul etmez", async () => {
    expect((await PATCH(request("revoke", { userId, sessionId }))).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("uzaktan çıkışı yeniden doğrulama sonrasına kadar bekletir", async () => {
    const response = await PATCH(request());
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "reauth_required", methods: { code: true } });
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.fresh.mockReturnValue(true);
    expect((await PATCH(request())).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("manage_student_device", {
      p_user: userId, p_actor: sessionId, p_handle: handle, p_action: "revoke",
    });
  });
  it("ortak cihazda süreyi hemen kısaltır, geçersiz kılınan oturumda listeyi göstermez", async () => {
    expect((await PATCH(request("temporary"))).status).toBe(200);
    expect(mocks.fresh).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValue({ data: [{ current_device: false, handle }] });
    expect((await GET(request())).status).toBe(503);
    mocks.rpc.mockResolvedValue({ data: [{ current_device: true, handle }] });
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.text()).not.toContain(sessionId);
  });
});

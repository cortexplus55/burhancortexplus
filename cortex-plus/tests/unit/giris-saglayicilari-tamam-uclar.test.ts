import { createSign, generateKeyPairSync } from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
  G-3 uçları (10 Aralık 2026): Apple'ın sunucudan sunucuya bildirimi ve Ayarlar'daki "Kaldır". Supabase, kurucu uyarısı
  ve Apple'ın anahtar listesi sahte; imza gerçek RSA anahtarıyla.
*/

const state = vi.hoisted(() => ({
  tokenRows: new Map<string, { user_id: string; apple_sub: string }>(),
  identitySub: null as string | null,
  deleted: [] as string[],
  rpc: [] as { name: string; args: Record<string, unknown> }[],
  audit: [] as Record<string, unknown>[],
  alerts: [] as unknown[],
  user: null as Record<string, unknown> | null,
  unlinked: [] as unknown[],
  revoked: [] as string[],
}));

vi.mock("@/lib/api/guards", () => ({ guestLimit: async () => null }));
vi.mock("@/lib/founder-cockpit/settings", () => ({ loadCockpitSettings: async () => ({ settings: { alertEmail: "kurucu@example.com" } }) }));
vi.mock("@/lib/founder-cockpit/alert-dispatch", () => ({
  dispatchFounderAlerts: async (_service: unknown, candidates: unknown[]) => {
    state.alerts.push(...candidates);
    return { sent: candidates.length, skipped: 0, failed: 0, logMissing: false };
  },
}));
vi.mock("@/lib/auth/apple-server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/apple-server")>();
  return {
    ...actual,
    revokeStoredAppleToken: async (_service: unknown, userId: string) => (state.revoked.push(userId), "revoked"),
  };
});
vi.mock("@/lib/supabase/server", () => {
  const service = {
    from: (table: string) => {
      if (table === "audit_logs") return { insert: async (row: Record<string, unknown>) => (state.audit.push(row), { error: null }) };
      return {
        select: () => ({
          eq: (_column: string, value: string) => ({
            limit: () => ({
              maybeSingle: async () => ({ data: [...state.tokenRows.values()].find((row) => row.apple_sub === value) ?? null }),
            }),
          }),
        }),
        delete: () => ({ eq: async (_column: string, value: string) => (state.deleted.push(value), { error: null }) }),
      };
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.rpc.push({ name, args });
      if (name === "user_id_for_apple_sub") return { data: args.p_sub === state.identitySub ? "u-kimlik" : null, error: null };
      return { data: null, error: null };
    },
  };
  return {
    createServiceClient: () => service,
    createClient: async () => ({
      auth: {
        getUser: async () => ({ data: { user: state.user } }),
      },
    }),
  };
});

import { POST as webhook } from "@/app/api/webhooks/apple-signin/route";
import { resetAppleKeysForTests } from "@/lib/auth/apple-notifications";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1" };
function jws(events: Record<string, unknown>) {
  const head = Buffer.from(JSON.stringify({ alg: "RS256", kid: "k1" })).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({ iss: "https://appleid.apple.com", aud: "app.cortexplus.mobile", iat: 1, events: JSON.stringify(events) }),
  ).toString("base64url");
  const signer = createSign("RSA-SHA256");
  signer.update(`${head}.${body}`);
  return `${head}.${body}.${signer.sign(privateKey).toString("base64url")}`;
}
const post = (payload: unknown) =>
  webhook(new Request("http://localhost/api/webhooks/apple-signin", { method: "POST", body: JSON.stringify({ payload }) }));

beforeEach(() => {
  resetAppleKeysForTests();
  state.tokenRows = new Map([["u-1", { user_id: "u-1", apple_sub: "001.sub" }]]);
  state.identitySub = null;
  state.deleted = [];
  state.rpc = [];
  state.audit = [];
  state.alerts = [];
  state.unlinked = [];
  state.revoked = [];
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 }));
});

describe("Apple bildirim ucu", () => {
  it("erişim kaldırıldı: belirteç silinir, oturumlar kapanır, denetim kaydı", async () => {
    const response = await post(jws({ type: "consent-revoked", sub: "001.sub", event_time: 5 }));
    expect(response.status).toBe(200);
    expect(state.deleted).toEqual(["u-1"]);
    expect(state.rpc).toContainEqual({ name: "admin_reset_device_sessions", args: { p_user: "u-1" } });
    expect(state.audit).toEqual([
      expect.objectContaining({ action: "auth.apple_consent_revoked", entity_id: "u-1", metadata: { eventTime: 5 } }),
    ]);
  });

  it("Apple hesabı silindi: yalnız denetim kaydı ve kurucuya bildirim; hesap ve oturum dokunulmaz", async () => {
    await post(jws({ type: "account-deleted", sub: "001.sub" }));
    expect(state.deleted).toEqual([]);
    expect(state.rpc.some((call) => call.name === "admin_reset_device_sessions")).toBe(false);
    expect(state.audit.map((row) => row.action)).toEqual(["auth.apple_account_deleted"]);
    expect(state.alerts).toEqual([expect.objectContaining({ kind: "account", key: "apple-account-deleted:u-1" })]);
  });

  it("e-posta yönlendirmesi: denetim kaydı; belirteci olmayan hesap Apple kimliğinden bulunur", async () => {
    state.identitySub = "002.sub";
    await post(jws({ type: "email-disabled", sub: "002.sub" }));
    expect(state.audit).toEqual([expect.objectContaining({ action: "auth.apple_email_disabled", entity_id: "u-kimlik" })]);
  });

  it("tanınmayan hesap 200 (Apple yeniden göndermesin); geçersiz imza 400", async () => {
    expect((await post(jws({ type: "consent-revoked", sub: "yok" }))).status).toBe(200);
    expect(state.audit).toEqual([]);
    const tampered = jws({ type: "consent-revoked", sub: "001.sub" }).slice(0, -4) + "AAAA";
    expect((await post(tampered)).status).toBe(400);
    expect((await post("bozuk")).status).toBe(400);
    expect(state.deleted).toEqual([]);
  });
});

// "Kaldır" ucunun testleri G-4 (11 Aralık 2026) ile güvenlik kontrolleri eklenince guvenli-elle-baglama-uclar.test.ts dosyasına taşındı.

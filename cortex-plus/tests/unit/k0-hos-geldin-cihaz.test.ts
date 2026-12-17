import { beforeEach, describe, expect, it, vi } from "vitest";

/* K0: hoş geldin kredisi cihaz başına bir kez (free_daily_credits açıkken); kapalıyken bugünkü gibi. */

const state = vi.hoisted(() => ({
  flagOn: false,
  cookie: undefined as string | undefined,
  owners: new Map<string, string>(),
  grants: [] as string[],
  appMetadata: {} as Record<string, unknown>,
}));

vi.mock("@/lib/admin/feature-flags", () => ({ isFeatureEnabled: async () => state.flagOn }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "cp_did" && state.cookie ? { value: state.cookie } : undefined),
    set: (_n: string, value: string) => {
      state.cookie = value;
    },
  }),
}));
vi.mock("@/lib/notifications/in-app", () => ({ notifyInApp: vi.fn(async () => undefined) }));
vi.mock("@/lib/credits/service", () => ({
  grantWelcomeCredits: async (_service: unknown, userId: string) => {
    state.grants.push(userId);
    return { granted: 25, verified: true };
  },
}));

const { grantWelcomeWithNotice } = await import("@/lib/credits/welcome");

const service = {
  rpc: async (name: string, args: Record<string, string>) => {
    if (name === "account_verified") return { data: true, error: null };
    if (name === "claim_device_reward") {
      const key = `${args.p_device_hash}:${args.p_kind}`;
      const owner = state.owners.get(key);
      if (!owner) {
        state.owners.set(key, args.p_user_id);
        return { data: true, error: null };
      }
      return { data: owner === args.p_user_id, error: null };
    }
    return { data: null, error: null };
  },
  auth: { admin: { getUserById: async () => ({ data: { user: { app_metadata: state.appMetadata } } }) } },
} as never;

beforeEach(() => {
  state.flagOn = false;
  state.cookie = undefined;
  state.owners.clear();
  state.grants = [];
  state.appMetadata = {};
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});

describe("hoş geldin kredisi ve cihaz", () => {
  it("bayrak kapalıyken iki hesap da alır (bugünkü davranış)", async () => {
    expect((await grantWelcomeWithNotice(service, "u1")).granted).toBe(25);
    expect((await grantWelcomeWithNotice(service, "u2")).granted).toBe(25);
  });

  it("bayrak açıkken aynı cihazdan ikinci hesap hoş geldin almaz", async () => {
    state.flagOn = true;
    expect((await grantWelcomeWithNotice(service, "u1")).granted).toBe(25);
    expect((await grantWelcomeWithNotice(service, "u2")).granted).toBe(0);
    expect(state.grants).toEqual(["u1"]);
  });

  it("Google ile geçici e-postada tutulan hesap almaz", async () => {
    state.flagOn = true;
    state.appMetadata = { reward_hold: "disposable_email" };
    expect((await grantWelcomeWithNotice(service, "u3")).granted).toBe(0);
    expect(state.grants).toEqual([]);
  });
});

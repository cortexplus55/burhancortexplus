import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
  API kapısı (`withUser`) tekrarlı sorguları (4 Aralık 2026, yük testi). Her API isteği hesap satırını ve `is_admin`
  RPC'sini ayrı ayrı soruyordu. Ara katmanın 45 sn'lik oturum kaydı hesabı doğrular, "yönetici değil" cevabı 45 sn
  tutulur; ikisi tek Redis turunda okunur. Olumlu yönetici cevabı hiç tutulmaz (geri alınan yetki gecikmesin).
*/

vi.mock("server-only", () => ({}));

const db = vi.hoisted(() => ({
  user: { id: "u1", email: "o@x.test" } as { id: string; email: string } | null,
  admin: false,
  profileReads: 0,
  adminRpcs: 0,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: db.user } }) } }),
  createServiceClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (table === "profiles") db.profileReads += 1;
            return { data: { id: db.user?.id, deleted_at: null }, error: null };
          },
        }),
      }),
    }),
    rpc: async (name: string) => {
      if (name === "is_admin") db.adminRpcs += 1;
      return { data: db.admin, error: null };
    },
  }),
}));

import { withUser } from "@/lib/api/guards";
import { isAdminUser } from "@/lib/auth/roles";
import { invalidateSessionUserContext } from "@/lib/auth/session-context";
import { resetSharedCacheForTests, sharedCacheGet, sharedCacheSet } from "@/lib/cache/shared-ttl-cache";
import { sessionGateKey, sessionNotAdminKey } from "@/lib/auth/session-keys";

const request = () => new Request("https://cortexplus.app/api/x", { headers: { cookie: "sb-proje-auth-token=x" } });
const options = { scope: `kapi-${Math.random()}`, limit: 1_000, dailyLimit: 10_000 };

beforeEach(() => {
  resetSharedCacheForTests({ cache: true });
  db.user = { id: "u1", email: "o@x.test" };
  db.admin = false;
  db.profileReads = 0;
  db.adminRpcs = 0;
});
afterEach(() => resetSharedCacheForTests());

describe("API kapısı: önbellekle tekrarlı sorgu yok", () => {
  it("ilk istek iki sorguyu yapar ve 'yönetici değil' cevabını yazar; ikinci istek ikisini de atlar", async () => {
    await sharedCacheSet(sessionGateKey("u1"), { active: true, primary_role: "student", onboarding_completed_at: "2026-10-01", deleted_at: null }, 45);

    const first = await withUser(request(), options);
    expect(first.ok).toBe(true);
    expect(db.adminRpcs).toBe(1);
    // Oturum kaydı hesabı doğruladı: hesap satırı okunmadı.
    expect(db.profileReads).toBe(0);
    expect(await sharedCacheGet(sessionNotAdminKey("u1"))).toBe(true);

    const second = await withUser(request(), options);
    expect(second.ok && second.ctx.isAdmin).toBe(false);
    expect(db.adminRpcs).toBe(1);
    expect(db.profileReads).toBe(0);
    // Rotanın sonraki yönetici sorusu da RPC'ye gitmez (aynı istemci, önceden yazılmış cevap).
    if (second.ok) expect(await isAdminUser(second.ctx.service, "u1")).toBe(false);
    expect(db.adminRpcs).toBe(1);
  });

  it("oturum kaydı yoksa hesap satırı eskisi gibi okunur", async () => {
    const out = await withUser(request(), options);
    expect(out.ok).toBe(true);
    expect(db.profileReads).toBe(1);
  });

  it("yöneticinin cevabı tutulmaz: her istek veritabanına sorar", async () => {
    db.admin = true;
    await withUser(request(), options);
    await withUser(request(), options);
    expect(db.adminRpcs).toBe(2);
    expect(await sharedCacheGet(sessionNotAdminKey("u1"))).toBeNull();
  });

  it("yetki verilince 'yönetici değil' kaydı silinir", async () => {
    await withUser(request(), options);
    expect(await sharedCacheGet(sessionNotAdminKey("u1"))).toBe(true);
    await invalidateSessionUserContext("u1");
    expect(await sharedCacheGet(sessionNotAdminKey("u1"))).toBeNull();
  });
});

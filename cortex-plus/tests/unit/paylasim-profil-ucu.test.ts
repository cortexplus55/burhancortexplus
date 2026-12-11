import { beforeEach, describe, expect, it, vi } from "vitest";

/*
  Paylaşım kartının profil ucu (11 Aralık 2026, L-3): ad yalnız 18 yaşından büyük olduğunu beyan eden öğrenciye;
  beyan yoksa ya da 18 altıysa ad hiç dönmez. Davet bağlantısı ana sayfa + kod. Okul adı ve e-posta dönmez.
*/

const state = {
  profile: { full_name: "deniz yılmaz", referral_code: "AB12CD", school_name: "Örnek Lisesi" } as Record<string, unknown> | null,
  age: [] as { evidence: unknown; accepted_at: string }[],
  ageError: null as { message: string } | null,
};

function chain(result: () => unknown) {
  const self: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "limit"]) self[method] = () => self;
  self.maybeSingle = async () => result();
  self.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
  return self;
}

vi.mock("@/lib/api/guards", () => ({
  withUser: async () => ({
    ok: true,
    ctx: {
      userId: "u1",
      supabase: { from: () => chain(() => ({ data: state.profile, error: null })) },
      service: { from: () => chain(() => ({ data: state.age, error: state.ageError })) },
    },
  }),
}));
vi.mock("@/lib/app-url", () => ({ appOrigin: () => "https://cortexplus.app" }));
vi.mock("@/lib/credits/invite-code", () => ({ ensureReferralCode: async (_s: unknown, _u: string, code: string | null) => code ?? "NEW123" }));

const call = async () => {
  const { GET } = await import("@/app/api/share/profile/route");
  const response = await GET(new Request("https://cortexplus.app/api/share/profile"));
  return (await response.json()) as Record<string, unknown>;
};

describe("paylaşım profili ucu", () => {
  beforeEach(() => {
    state.profile = { full_name: "deniz yılmaz", referral_code: "AB12CD", school_name: "Örnek Lisesi" };
    state.age = [];
    state.ageError = null;
  });

  it("18 yaşından büyük beyanında ilk ad döner; okul adı ve e-posta hiç dönmez", async () => {
    state.age = [{ evidence: { minor: false, guardianAck: false }, accepted_at: "2026-11-20T10:00:00Z" }];
    const body = await call();
    expect(body).toEqual({ inviteUrl: "https://cortexplus.app/?ref=AB12CD", name: "Deniz", nameAllowed: true });
    expect(JSON.stringify(body)).not.toMatch(/Lisesi|@/);
  });

  it("18 altı, beyansız ya da okunamayan beyanda ad yok", async () => {
    state.age = [{ evidence: { minor: true, guardianAck: true }, accepted_at: "2026-11-20T10:00:00Z" }];
    expect(await call()).toMatchObject({ name: null, nameAllowed: false });
    state.age = [];
    expect(await call()).toMatchObject({ name: null, nameAllowed: false });
    state.age = [{ evidence: { minor: false }, accepted_at: "2026-11-20T10:00:00Z" }];
    state.ageError = { message: "boom" };
    expect(await call()).toMatchObject({ name: null, nameAllowed: false });
  });

  it("kod yoksa üretilir; davet bağlantısı ana sayfaya gider", async () => {
    state.profile = { full_name: null, referral_code: null };
    expect(await call()).toMatchObject({ inviteUrl: "https://cortexplus.app/?ref=NEW123", name: null });
  });
});

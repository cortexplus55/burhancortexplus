import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/*
  Paket J1 (31 Ekim 2026, ürün sahibinin kararları):
   #1 "Hemen gir, içeride onayla": kayıt sunucuda açılır (doğrulama ekranı yok), doğrulanmamışlık
      `app_metadata.email_unverified` ile taşınır; davet hediyesi yalnız doğrulanınca (SQL account_verified).
   #2 Kayıt sihirbazı 3 adım: sınıf + hedef sınav, anlatım tarzı, hesap.
   #3 İlk doz bedava: ücretsizde ilk hazırlığın 1. konusu tam açık, 25 sayfa; 2. konu ve final adımları Plus ekranı.
*/

const h = vi.hoisted(() => {
  process.env.APP_SECRET = "test-secret-for-j1";
  return {
    created: [] as Record<string, unknown>[],
    sessionId: null as string | null,
    updated: [] as { id: string; attrs: Record<string, unknown> }[],
    users: new Map<string, { id: string; email: string; app_metadata: Record<string, unknown>; user_metadata: Record<string, unknown> }>(),
    aliasTaken: false,
    blocked: [] as string[],
    createError: null as null | { message: string; status?: number },
    afterJobs: [] as (() => unknown)[],
    mails: [] as { to: string; url: string }[],
  };
});

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (job: () => unknown) => {
    h.afterJobs.push(job);
  },
}));
vi.mock("@/lib/api/guards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/guards")>()),
  guestLimit: async () => null,
}));
vi.mock("@/lib/email/mailer", () => ({
  sendVerifyEmail: vi.fn(async (input: { to: string; url: string }) => {
    h.mails.push({ to: input.to, url: input.url });
    return { ok: true };
  }),
}));
vi.mock("@/lib/supabase/server", () => {
  const service = {
    from: (table: string) => {
      const builder = {
        select: () => builder,
        eq: (_col: string, value: unknown) => {
          (builder as { value?: unknown }).value = value;
          return builder;
        },
        limit: async () => ({
          data: table === "blocked_email_domains" && h.blocked.includes(String((builder as { value?: unknown }).value)) ? [{ domain: "x" }] : [],
          error: null,
        }),
      };
      return builder;
    },
    rpc: async (name: string) => (name === "email_alias_taken" ? { data: h.aliasTaken, error: null } : { data: null, error: null }),
    auth: {
      getUser: async () => ({ data: { user: h.sessionId ? { id: h.sessionId } : null } }),
      admin: {
        createUser: async (attrs: Record<string, unknown>) => {
          if (h.createError) return { data: { user: null }, error: h.createError };
          h.created.push(attrs);
          const user = {
            id: "11111111-2222-4333-8444-555555555555",
            email: String(attrs.email),
            app_metadata: attrs.app_metadata as Record<string, unknown>,
            user_metadata: attrs.user_metadata as Record<string, unknown>,
          };
          h.users.set(user.id, user);
          return { data: { user }, error: null };
        },
        getUserById: async (id: string) => ({ data: { user: h.users.get(id) ?? null }, error: null }),
        updateUserById: async (id: string, attrs: Record<string, unknown>) => {
          h.updated.push({ id, attrs });
          const user = h.users.get(id);
          if (user && attrs.app_metadata) user.app_metadata = attrs.app_metadata as Record<string, unknown>;
          return { data: { user }, error: null };
        },
      },
    },
  };
  return { createServiceClient: () => service, createClient: async () => service };
});

const read = (path: string) => readFileSync(path, "utf8");

function signupRequest(body: Record<string, unknown>) {
  return new Request("https://cortexplus.app/api/auth/signup", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "10.1.1.1" },
    body: JSON.stringify(body),
  });
}

const VALID = {
  email: "Ayse.Yilmaz@okul.edu.tr",
  password: "Guvenli2026",
  fullName: "Ayşe Yılmaz",
  gradeLevel: "12. sınıf",
  learningGoal: "YKS hazırlık",
  tutorStyle: "step_by_step",
  consentAcceptedAt: "2026-10-31T10:00:00.000Z",
  referralCode: "ABC123",
  // Faz 2 (madde 6): sunucu üç onayı da ister.
  termsAccepted: true,
  kvkkAccepted: true,
  ageConfirmed: true,
};

beforeEach(() => {
  h.sessionId = null;
  h.created.length = 0;
  h.updated.length = 0;
  h.afterJobs.length = 0;
  h.mails.length = 0;
  h.users.clear();
  h.aliasTaken = false;
  h.blocked = [];
  h.createError = null;
});

describe("#1 hemen gir, içeride onayla", () => {
  it("imzalı bağlantı: kullanıcı ve e-postaya bağlı, 7 gün, kurcalanınca geçersiz", async () => {
    const { verifyEmailToken, readEmailToken, tokenMatchesEmail, VERIFY_TTL_MS } = await import("@/lib/auth/email-verification");
    const now = Date.UTC(2026, 9, 31);
    const token = verifyEmailToken("11111111-2222-4333-8444-555555555555", "Ayse@Okul.edu.tr", now)!;
    expect(token).not.toContain("ayse");
    const parsed = readEmailToken(token, now + 1000)!;
    expect(parsed.userId).toBe("11111111-2222-4333-8444-555555555555");
    expect(tokenMatchesEmail(parsed, "ayse@okul.edu.tr")).toBe(true);
    expect(tokenMatchesEmail(parsed, "baska@okul.edu.tr")).toBe(false);
    expect(readEmailToken(token, now + VERIFY_TTL_MS + 1)).toBeNull();
    expect(readEmailToken(`${token.slice(0, -2)}00`, now)).toBeNull();
    expect(readEmailToken("bozuk", now)).toBeNull();
  });

  it("kayıt ucu hesabı doğrulama beklemeden açar; bayrak sunucuda; doğrulama e-postası arkadan", async () => {
    const { POST } = await import("@/app/api/auth/signup/route");
    const response = await POST(signupRequest(VALID));
    expect(response.status).toBe(200);
    expect(h.created).toHaveLength(1);
    const attrs = h.created[0]!;
    expect(attrs).toMatchObject({ email: "ayse.yilmaz@okul.edu.tr", email_confirm: true, app_metadata: { email_unverified: true } });
    expect(attrs.user_metadata).toMatchObject({ full_name: "Ayşe Yılmaz", grade_level: "12. sınıf", learning_goal: "YKS hazırlık", referral_code: "ABC123" });
    expect(h.mails).toHaveLength(0);
    await Promise.all(h.afterJobs.map((job) => job()));
    expect(h.mails).toHaveLength(1);
    expect(h.mails[0]!.url).toContain("/api/auth/eposta-dogrula?t=");
  });

  it("kapı sunucuda: zayıf şifre, tek kullanımlık adres, aynı Gmail kutusu, kayıtlı adres; düşen uç eski yola", async () => {
    const { POST } = await import("@/app/api/auth/signup/route");
    expect((await POST(signupRequest({ ...VALID, password: "kisa" }))).status).toBe(400);
    expect((await POST(signupRequest({ ...VALID, email: "a@mailinator.com" }))).status).toBe(400);
    h.blocked = ["yeni-gecici.io"];
    expect((await POST(signupRequest({ ...VALID, email: "a@yeni-gecici.io" }))).status).toBe(400);
    h.aliasTaken = true;
    expect((await POST(signupRequest({ ...VALID, email: "ali.veli+2@gmail.com" }))).status).toBe(409);
    h.aliasTaken = false;
    h.createError = { message: "A user with this email address has already been registered", status: 422 };
    expect((await POST(signupRequest(VALID))).status).toBe(409);
    h.createError = { message: "Database error", status: 500 };
    const down = await POST(signupRequest(VALID));
    expect(down.status).toBe(503);
    expect(await down.json()).toMatchObject({ fallback: true });
  });

  it.each(["same", "other", "guest"])("davet yalnız hesabın ilk doğrulamasında ve kendi oturumunda açılır (%s)", async (session) => {
    const { createPrepInviteToken, prepInviteSignupHref } = await import("@/lib/learning/prep-invite");
    const invite = createPrepInviteToken("11111111-2222-4333-8444-555555555555")!;
    const next = new URL(prepInviteSignupHref(invite, "ABC123"), "https://cortexplus.app").searchParams.get("next");
    const { POST } = await import("@/app/api/auth/signup/route");
    await POST(signupRequest({ ...VALID, next }));
    await Promise.all(h.afterJobs.map((job) => job()));
    const url = new URL(h.mails[0]!.url);
    expect(url.href).not.toContain(invite);
    const user = [...h.users.values()][0]!;
    h.sessionId = session === "same" ? user.id : session === "other" ? "other" : null;
    const { GET } = await import("@/app/api/auth/eposta-dogrula/route");
    const verify = async () => (await GET(new Request("https://cortexplus.app/api/auth/eposta-dogrula" + url.search))).headers.get("location");
    const home = "https://cortexplus.app/ogretmen?eposta=dogrulandi";
    expect(await verify()).toBe(session === "same" ? "https://cortexplus.app" + next : home);
    expect(user.app_metadata.email_unverified).toBe(false);
    expect(await verify()).toBe(home);
  });

  it("doğrulama bağlantısı bayrağı kaldırır (öbür alanlar kalır); bozuk bağlantı 'geçersiz'", async () => {
    const { POST } = await import("@/app/api/auth/signup/route");
    await POST(signupRequest(VALID));
    await Promise.all(h.afterJobs.map((job) => job()));
    const url = new URL(h.mails[0]!.url);
    const user = [...h.users.values()][0]!;
    user.app_metadata = { ...user.app_metadata, provider: "email", providers: ["email"] };
    const { GET } = await import("@/app/api/auth/eposta-dogrula/route");
    const ok = await GET(new Request(`https://cortexplus.app/api/auth/eposta-dogrula${url.search}`));
    expect(ok.headers.get("location")).toBe("https://cortexplus.app/ogretmen?eposta=dogrulandi"); // 6 Kasım 2026: /dashboard sorguyu düşürüyordu, şerit notu görmüyordu
    expect(user.app_metadata).toEqual({ email_unverified: false, provider: "email", providers: ["email"] });
    const bad = await GET(new Request("https://cortexplus.app/api/auth/eposta-dogrula?t=bozuk"));
    expect(bad.headers.get("location")).toBe("https://cortexplus.app/ogretmen?eposta=gecersiz");
  });

  it("sihirbaz sunucu kaydı + şifreyle giriş; düşerse AYNI uca yeniden (Supabase'in kendi e-postası yok); şerit kabukta; Google ile girilince şifre değişir", () => {
    const wizard = read("src/app/kayit/signup-wizard.tsx");
    // 10 Aralık 2026 (PR-2): hesap açma ortak dosyada (`email-signup.ts`); sihirbaz ve uygulamanın kayıt sayfası çağırır.
    expect(wizard).toContain("createEmailAccount(");
    const shared = read("src/lib/auth/email-signup.ts");
    expect(shared).toContain('await fetch("/api/auth/signup"');
    expect(shared).toContain("await createClient().auth.signInWithPassword({ email: body.email, password: body.password })");
    // 8 Kasım 2026: Supabase'in kendi kayıt yolu ve e-postası kalktı; yalnız bizim uç (doğrulama Resend'den).
    for (const source of [wizard, shared]) {
      expect(source).not.toContain("auth.signUp(");
      expect(source).not.toContain("emailRedirectTo");
    }
    expect(shared).toContain("if (response.status < 500 && !parsed.fallback)");
    expect(shared).toContain("attempt < 2");
    expect(read("src/components/parity/sor-shell.tsx")).toContain("{account?.isAdmin ? null : <EmailVerifyBanner initialUnverified={emailUnverified} />}");
    const banner = read("src/components/auth/email-verify-banner.tsx");
    expect(banner).toContain("📩 Hesabını güvenceye almak için e-postanı doğrula.");
    // Kabukta Suspense istemesin: adres window'dan okunur (yalnız açıklamada anılır).
    expect(banner).not.toMatch(/import \{[^}]*useSearchParams/);
    // 10 Aralık 2026: dönüş sonrası tek işlevde; Google ya da Apple bu adresi doğrulanmış vermeli.
    expect(read("src/app/auth/callback/route.ts")).toContain("afterProviderSignIn(");
    const after = read("src/lib/auth/after-provider-sign-in.ts");
    expect(after).toContain('const CLAIM_PROVIDERS = new Set(["google", "apple"]);');
    expect(after).toContain("password: randomBytes(24).toString(\"base64url\")");
  });
});

describe("#1 SQL: doğrulanmamış hesap davet hediyesi almaz", () => {
  const db = new PGlite();
  const FLAGGED = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const VERIFIED = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const OLD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

  beforeAll(async () => {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz, raw_app_meta_data jsonb);
      CREATE TABLE public.profiles (id uuid PRIMARY KEY, created_at timestamptz NOT NULL);
      CREATE TABLE public.blocked_email_domains (domain text PRIMARY KEY);
      CREATE FUNCTION public.account_grandfathered(p_user_id uuid) RETURNS boolean LANGUAGE sql AS $$
        SELECT COALESCE((SELECT created_at < timestamptz '2026-09-05 00:00:00+00' FROM public.profiles WHERE id = p_user_id), false) $$;`);
    await db.query(
      `INSERT INTO auth.users VALUES ($1, 'a@okul.edu.tr', now(), '{"email_unverified": true}'),
         ($2, 'b@okul.edu.tr', now(), '{"email_unverified": false, "provider": "email"}'),
         ($3, 'c@okul.edu.tr', NULL, '{}')`,
      [FLAGGED, VERIFIED, OLD],
    );
    await db.query(`INSERT INTO public.profiles VALUES ($1, '2026-10-31'), ($2, '2026-10-31'), ($3, '2026-09-01')`, [FLAGGED, VERIFIED, OLD]);
    await db.exec(read("supabase/migrations/20261031180000_instant_signup_verified.sql"));
  });

  afterAll(async () => {
    await db.close();
  });

  it("bayraklı hesap doğrulanmamış, bayrağı kalkmış hesap doğrulanmış, eski hesap aynen", async () => {
    const verified = async (id: string) => (await db.query<{ v: boolean }>("SELECT public.account_verified($1) AS v", [id])).rows[0]!.v;
    expect(await verified(FLAGGED)).toBe(false);
    expect(await verified(VERIFIED)).toBe(true);
    expect(await verified(OLD)).toBe(true);
    const sql = read("supabase/migrations/20261031180000_instant_signup_verified.sql").replace(/^--.*$/gm, "");
    expect(sql).not.toMatch(/\bDROP\b/);
  });
});

describe("#2 kayıt sihirbazı 3 adım", () => {
  it("sınıf + hedef sınav, anlatım tarzı, hesap; avatar ve odak ders adımı yok, varsayılan avatar", async () => {
    const { STUDENT_SIGNUP_STEPS, AVATAR_OPTIONS } = await import("@/lib/parity/signup");
    expect([...STUDENT_SIGNUP_STEPS]).toEqual(["level", "tutor-style", "account"]);
    const wizard = read("src/app/kayit/signup-wizard.tsx");
    expect(wizard).not.toContain('step === "avatar"');
    expect(wizard).not.toContain('step === "subject"');
    expect(wizard).toContain("disabled={!draft.gradeLevel || !draft.learningGoal}");
    expect(wizard).toContain("avatarEmoji: draft.avatarEmoji ?? AVATAR_OPTIONS[0]");
    expect(AVATAR_OPTIONS.length).toBeGreaterThan(0);
  });
});

// #3 "ilk doz bedava" (ücretsiz hesapta 1. konu kilidi) Merkezi Kredi ile kalktı (3 Aralık 2026): kredi-kapisi.test.ts.

describe("Merkezi Kredi: eski kapı tek pencereyi çizer", () => {
  it("yükseltme kapısı Yetersiz Kredi penceresini kullanır; kazanım rozetleri yok", () => {
    expect(read("src/components/paywall/upgrade-sheet.tsx")).toContain("<InsufficientCreditsDialog");
  });
});

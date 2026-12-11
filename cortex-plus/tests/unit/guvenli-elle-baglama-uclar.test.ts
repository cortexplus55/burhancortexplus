import { beforeEach, describe, expect, it, vi } from "vitest";

/*
  Güvenli elle bağlamanın uçları (11 Aralık 2026, G-4): bağlamayı başlatma, kaldırma, kimlik doğrulama (şifre ve
  e-posta kodu), "Bu ben değilim" ve Google / Apple dönüşü. Supabase, e-posta ve bildirim sahte; tablolar bellekte.
*/

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  rpc: [] as { name: string; args: Record<string, unknown> }[],
  rpcResult: {} as Record<string, unknown>,
  user: null as Record<string, unknown> | null,
  accessToken: null as string | null,
  cookies: new Map<string, { value: string; options?: Record<string, unknown> }>(),
  unlinked: [] as unknown[],
  revoked: [] as string[],
  mails: [] as { to: string; subject: string; text: string; html: string }[],
  notifications: [] as Record<string, unknown>[],
  passwordOk: true,
  exchange: null as { user: Record<string, unknown>; accessToken: string } | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", () => ({ guestLimit: async () => null }));
vi.mock("@/lib/auth/provider-settings", () => ({ loadAuthProviders: async () => ({ google: true, apple: true }) }));
vi.mock("@/lib/auth/after-provider-sign-in", () => ({
  afterProviderSignIn: async (_user: unknown, next: string) => next,
  providerSignInDeps: () => ({}),
}));
vi.mock("@/lib/auth/apple-server", () => ({
  revokeStoredAppleToken: async (_service: unknown, userId: string) => (state.revoked.push(userId), "revoked"),
  captureAppleProviderToken: async () => undefined,
}));
vi.mock("@/lib/email/mailer", () => ({
  sendEmail: async (mail: { to: string; subject: string; text: string; html: string }) => (state.mails.push(mail), { ok: true }),
}));
vi.mock("@/lib/notifications/in-app", () => ({
  notifyInApp: async (_service: unknown, input: Row) => (state.notifications.push(input), "created"),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => state.cookies.get(name),
    set: (name: string, value: string, options?: Record<string, unknown>) => state.cookies.set(name, { value, options }),
  }),
}));
vi.mock("@supabase/supabase-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@supabase/supabase-js")>()),
  createClient: () => ({
    auth: {
      signInWithPassword: async () =>
        state.passwordOk
          ? { data: { user: state.user }, error: null }
          : { data: { user: null }, error: { status: 400, code: "invalid_credentials" } },
      signOut: async () => ({ error: null }),
    },
  }),
}));

/** Bellekte küçük PostgREST benzeri: eq, is, gte, order, limit, maybeSingle, single, insert, upsert, update, delete. */
function table(name: string) {
  state.tables[name] ??= [];
  const filters: ((row: Row) => boolean)[] = [];
  let op: "select" | "update" | "delete" = "select";
  let patch: Row = {};
  let returning = false;
  let inserted: Row[] | null = null;
  const rows = () => state.tables[name]!.filter((row) => filters.every((f) => f(row)));
  const run = async () => {
    if (inserted) return { data: inserted, error: null };
    if (op === "delete") {
      const gone = new Set(rows());
      state.tables[name] = state.tables[name]!.filter((row) => !gone.has(row));
      return { data: null, error: null };
    }
    if (op === "update") {
      const hit = rows();
      for (const row of hit) Object.assign(row, patch);
      return { data: returning ? hit : null, error: null };
    }
    return { data: rows(), error: null };
  };
  const query: Record<string, unknown> = {
    select: () => ((returning = true), query),
    eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), query),
    is: (column: string, value: unknown) => (filters.push((row) => (row[column] ?? null) === value), query),
    gte: (column: string, value: string) => (filters.push((row) => String(row[column]) >= value), query),
    order: () => query,
    limit: () => query,
    maybeSingle: async () => ({ data: (await run()).data?.[0] ?? null, error: null }),
    single: async () => ({ data: (await run()).data?.[0] ?? null, error: null }),
    insert: (input: Row) => {
      if (name === "account_security_events") {
        const duplicate = state.tables[name]!.some(
          (row) => input.identity_id && row.identity_id === input.identity_id && row.kind === input.kind,
        );
        if (duplicate) {
          inserted = [];
          return {
            select: () => ({ single: async () => ({ data: null, error: { code: "23505" } }) }),
            then: (resolve: (value: unknown) => void) => resolve({ error: { code: "23505" } }),
          };
        }
      }
      const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), undone_at: null, ...input };
      state.tables[name]!.push(row);
      inserted = [row];
      return query;
    },
    upsert: async (input: Row) => {
      const keys = name === "identity_link_permits" ? ["user_id", "provider"] : ["user_id"];
      state.tables[name] = state.tables[name]!.filter((row) => !keys.every((key) => row[key] === input[key]));
      state.tables[name]!.push({ ...input });
      return { error: null };
    },
    update: (value: Row) => ((op = "update"), (patch = value), query),
    delete: () => ((op = "delete"), query),
    then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) => run().then(resolve, reject),
  };
  return query;
}

vi.mock("@/lib/supabase/server", () => {
  const service = {
    from: (name: string) => table(name),
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.rpc.push({ name, args });
      if (name === "reauth_code_attempt") {
        const row = (state.tables.account_reauth_codes ?? []).find((item) => item.user_id === args.p_user);
        if (!row || Number(row.attempts) >= Number(args.p_max)) return { data: [], error: null };
        row.attempts = Number(row.attempts) + 1;
        return { data: [{ code_hash: row.code_hash, expires_at: row.expires_at, attempts: row.attempts }], error: null };
      }
      return { data: state.rpcResult[name] ?? null, error: null };
    },
  };
  return {
    createServiceClient: () => service,
    createClient: async () => ({
      auth: {
        getUser: async () => ({ data: { user: state.user } }),
        getClaims: async () => ({
          data: state.accessToken
            ? { claims: JSON.parse(Buffer.from(state.accessToken.split(".")[1]!, "base64url").toString("utf8")) }
            : null,
        }),
        unlinkIdentity: async (identity: unknown) => (state.unlinked.push(identity), { data: {}, error: null }),
        exchangeCodeForSession: async () =>
          state.exchange
            ? { data: { user: state.exchange.user, session: { access_token: state.exchange.accessToken } }, error: null }
            : { data: {}, error: { code: "bad_code" } },
      },
    }),
  };
});

import { POST as linkStart } from "@/app/api/auth/identity/link-start/route";
import { POST as unlink } from "@/app/api/auth/identity/unlink/route";
import { POST as reauth } from "@/app/api/auth/reauth/route";
import { POST as undo } from "@/app/api/auth/hesap-guvenligi/route";
import { GET as callback } from "@/app/auth/callback/route";
import { REAUTH_COOKIE, reauthProofValue, undoTokenFor } from "@/lib/auth/account-security";

const USER = "00000000-0000-4000-8000-000000000001";
const SESSION = "10000000-0000-4000-8000-0000000000aa";
const NEW_SESSION = "10000000-0000-4000-8000-0000000000bb";
const NOW_S = () => Math.floor(Date.now() / 1000);

function jwt(payload: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "HS256" })}.${part(payload)}.imza`;
}
const staleToken = () => jwt({ session_id: SESSION, amr: [{ method: "password", timestamp: NOW_S() - 3600 }] });
const freshToken = () => jwt({ session_id: SESSION, amr: [{ method: "password", timestamp: NOW_S() - 60 }] });

const req = (path: string, body: unknown) =>
  new Request(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body) });
const identities = (...providers: string[]) =>
  providers.map((provider) => ({ provider, identity_id: `${provider === "google" ? "3" : "4"}0000000-0000-4000-8000-000000000001` }));

beforeEach(() => {
  process.env.AUTH_MANUAL_LINKING = "on";
  process.env.APP_SECRET = "test-secret";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://ornek.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ornek";
  state.tables = {};
  state.rpc = [];
  state.rpcResult = {};
  state.cookies = new Map();
  state.unlinked = [];
  state.revoked = [];
  state.mails = [];
  state.notifications = [];
  state.passwordOk = true;
  state.exchange = null;
  state.user = { id: USER, email: "elif@example.com", identities: identities("email"), app_metadata: { provider: "email" } };
  state.accessToken = staleToken();
});

describe("bağlamayı başlatma", () => {
  it("son 10 dakikada doğrulama yoksa 403 ve doğrulama yolları; izin yazılmaz", async () => {
    const response = await linkStart(req("/api/auth/identity/link-start", { provider: "google" }));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "reauth_required",
      methods: { password: true, code: true, emailHint: "el•••@example.com" },
    });
    expect(state.tables.identity_link_permits ?? []).toEqual([]);
  });

  it("taze girişte ya da doğrulama çereziyle 10 dakikalık izin yazılır", async () => {
    state.accessToken = freshToken();
    expect((await linkStart(req("/api/auth/identity/link-start", { provider: "google" }))).status).toBe(200);
    const permit = state.tables.identity_link_permits![0]!;
    expect(permit).toMatchObject({ user_id: USER, provider: "google" });
    expect(Date.parse(String(permit.expires_at)) - Date.now()).toBeGreaterThan(9 * 60_000);

    state.tables.identity_link_permits = [];
    state.accessToken = staleToken();
    state.cookies.set(REAUTH_COOKIE, {
      value: reauthProofValue({ userId: USER, sessionId: SESSION, expiresAt: NOW_S() + 300 }, "test-secret"),
    });
    expect((await linkStart(req("/api/auth/identity/link-start", { provider: "apple" }))).status).toBe(200);
  });

  it("kapalı, zaten bağlı, günlük sınır", async () => {
    state.accessToken = freshToken();
    process.env.AUTH_MANUAL_LINKING = "";
    expect(await (await linkStart(req("/api/auth/identity/link-start", { provider: "google" }))).json()).toEqual({ error: "linking_off" });
    process.env.AUTH_MANUAL_LINKING = "on";
    state.user = { ...state.user!, identities: identities("email", "google") };
    expect(await (await linkStart(req("/api/auth/identity/link-start", { provider: "google" }))).json()).toEqual({ error: "already_linked" });
    state.user = { ...state.user!, identities: identities("email") };
    const at = new Date().toISOString();
    state.tables.account_security_events = [1, 2, 3].map(() => ({ user_id: USER, kind: "identity_linked", provider: "apple", created_at: at }));
    const limited = await linkStart(req("/api/auth/identity/link-start", { provider: "google" }));
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: "daily_limit" });
  });
});

describe("kaldırma", () => {
  beforeEach(() => {
    state.user = { ...state.user!, identities: identities("email", "apple") };
  });

  it("doğrulama yoksa 403; kaldırılmaz", async () => {
    const response = await unlink(req("/api/auth/identity/unlink", { provider: "apple" }));
    expect(response.status).toBe(403);
    expect(state.unlinked).toEqual([]);
  });

  it("24 saat içinde başka yöntem bağlandıysa kilit; yeni bağlanan yöntemin kendisi kaldırılabilir", async () => {
    state.accessToken = freshToken();
    state.user = { ...state.user!, identities: identities("email", "apple", "google") };
    state.tables.account_security_events = [
      { user_id: USER, kind: "identity_linked", provider: "google", created_at: new Date(Date.now() - 3_600_000).toISOString(), undone_at: null },
    ];
    const locked = await unlink(req("/api/auth/identity/unlink", { provider: "apple" }));
    expect(locked.status).toBe(409);
    expect(await locked.json()).toMatchObject({ error: "recent_link_lock", provider: "google" });
    expect(state.unlinked).toEqual([]);
    expect((await unlink(req("/api/auth/identity/unlink", { provider: "google" }))).status).toBe(200);
  });

  it("kaldırınca: kayıt, Apple iptali, e-posta ve bildirim ('Bu ben değilim' bağlantısıyla)", async () => {
    state.accessToken = freshToken();
    expect((await unlink(req("/api/auth/identity/unlink", { provider: "apple" }))).status).toBe(200);
    expect(state.unlinked).toHaveLength(1);
    expect(state.revoked).toEqual([USER]);
    expect(state.tables.account_security_events).toEqual([expect.objectContaining({ kind: "identity_unlinked", provider: "apple" })]);
    expect(state.mails).toEqual([expect.objectContaining({ to: "elif@example.com", subject: "Hesabından Apple ile giriş kaldırıldı" })]);
    expect(state.mails[0]!.html).toContain("/hesap-guvenligi?t=");
    expect(state.notifications).toEqual([expect.objectContaining({ kind: "account", actionUrl: expect.stringMatching(/^\/hesap-guvenligi\?t=/) })]);
  });

  it("son yöntem kaldırılamaz", async () => {
    state.user = { ...state.user!, identities: identities("apple") };
    state.accessToken = freshToken();
    expect(await (await unlink(req("/api/auth/identity/unlink", { provider: "apple" }))).json()).toEqual({ error: "last_method" });
  });
});

describe("kimlik doğrulama", () => {
  it("doğru şifre: aynı oturuma bağlı httpOnly çerez; yanlış şifre 400", async () => {
    state.passwordOk = false;
    expect(await (await reauth(req("/api/auth/reauth", { method: "password", password: "yanlis" }))).json()).toEqual({ error: "wrong_password" });
    expect(state.cookies.has(REAUTH_COOKIE)).toBe(false);
    state.passwordOk = true;
    expect((await reauth(req("/api/auth/reauth", { method: "password", password: "dogru" }))).status).toBe(200);
    const cookie = state.cookies.get(REAUTH_COOKIE)!;
    expect(cookie.options).toMatchObject({ httpOnly: true, sameSite: "strict", path: "/api/auth" });
    // Çerezle bağlama izni alınır.
    expect((await linkStart(req("/api/auth/identity/link-start", { provider: "google" }))).status).toBe(200);
  });

  it("şifresiz hesap şifreyle doğrulayamaz", async () => {
    state.user = { ...state.user!, identities: identities("google"), app_metadata: { provider: "google" } };
    expect((await reauth(req("/api/auth/reauth", { method: "password", password: "x" }))).status).toBe(409);
  });

  it("e-posta kodu: gönderilir, yanlış kod hak düşürür, doğru kod çerez verir", async () => {
    const sent = await reauth(req("/api/auth/reauth", { method: "send_code" }));
    expect(await sent.json()).toEqual({ ok: true, resendIn: 30, emailHint: "el•••@example.com" });
    const mail = state.mails[0]!;
    expect(mail.subject).toBe("Cortex Plus doğrulama kodun");
    const code = mail.text.match(/(\d{3}) (\d{3})/)!.slice(1).join("");

    // 30 saniye dolmadan yeniden gönderim yok.
    expect((await reauth(req("/api/auth/reauth", { method: "send_code" }))).status).toBe(429);

    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, "0");
    expect(await (await reauth(req("/api/auth/reauth", { method: "code", code: wrong }))).json()).toEqual({
      error: "wrong_code",
      remaining: 4,
    });
    expect((await reauth(req("/api/auth/reauth", { method: "code", code: `${code.slice(0, 3)} ${code.slice(3)}` }))).status).toBe(200);
    expect(state.cookies.has(REAUTH_COOKIE)).toBe(true);
    expect(state.tables.account_reauth_codes).toEqual([]);
  });

  it("deneme hakkı bitince doğru kod da kabul edilmez", async () => {
    await reauth(req("/api/auth/reauth", { method: "send_code" }));
    const code = state.mails[0]!.text.match(/(\d{3}) (\d{3})/)!.slice(1).join("");
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, "0");
    for (let i = 0; i < 5; i += 1) await reauth(req("/api/auth/reauth", { method: "code", code: wrong }));
    expect(await (await reauth(req("/api/auth/reauth", { method: "code", code }))).json()).toEqual({ error: "wrong_code", remaining: 0 });
    expect(state.cookies.has(REAUTH_COOKIE)).toBe(false);
  });
});

describe("Bu ben değilim", () => {
  const EVENT = "20000000-0000-4000-8000-000000000001";
  const token = () => undoTokenFor(EVENT, NOW_S() + 3600, "test-secret");

  it("bağlama olayı: kimlik silinir, bütün cihazlardan çıkış, destek talebi; ikinci basış 'zaten'", async () => {
    state.tables.account_security_events = [
      { id: EVENT, user_id: USER, kind: "identity_linked", provider: "apple", identity_id: "40000000-0000-4000-8000-000000000009", created_at: new Date().toISOString(), undone_at: null },
    ];
    state.rpcResult.undo_identity_link = { removed: true, provider: "apple" };
    const response = await undo(req("/api/auth/hesap-guvenligi", { t: token() }));
    expect(await response.json()).toEqual({ ok: true, kind: "identity_linked", provider: "apple", removed: true });
    expect(state.rpc.map((call) => call.name)).toEqual(["undo_identity_link", "admin_reset_device_sessions"]);
    expect(state.revoked).toEqual([USER]);
    expect(state.tables.support_requests).toEqual([expect.objectContaining({ user_id: USER, subject: expect.stringContaining("Hesap güvenliği") })]);
    expect(await (await undo(req("/api/auth/hesap-guvenligi", { t: token() }))).json()).toEqual({ ok: true, already: true });
  });

  it("geçersiz ya da süresi dolmuş bağlantı 404; hiçbir şey değişmez", async () => {
    expect((await undo(req("/api/auth/hesap-guvenligi", { t: "gu.bozuk.1.x".padEnd(20, "x") }))).status).toBe(404);
    const expired = undoTokenFor(EVENT, NOW_S() - 1, "test-secret");
    expect((await undo(req("/api/auth/hesap-guvenligi", { t: expired }))).status).toBe(404);
    expect(state.rpc).toEqual([]);
  });
});

describe("Google / Apple dönüşü", () => {
  const freshUser = () => ({
    id: USER,
    email: "elif@example.com",
    identities: [
      { provider: "email", created_at: "2026-01-01T00:00:00Z" },
      { provider: "google", identity_id: "30000000-0000-4000-8000-000000000001", created_at: new Date().toISOString() },
    ],
  });

  it("bağlama: kayıt, haber, eski oturum kapanır, Ayarlar'a 'tamam'", async () => {
    state.accessToken = freshToken();
    state.exchange = { user: freshUser(), accessToken: jwt({ session_id: NEW_SESSION }) };
    const response = await callback(new Request("http://localhost/auth/callback?code=k&p=google&l=1&next=%2Fayarlar"));
    expect(response.headers.get("location")).toBe("http://localhost/ayarlar?baglama=tamam&saglayici=google#giris-yontemleri");
    expect(state.tables.account_security_events).toEqual([expect.objectContaining({ kind: "identity_linked", provider: "google" })]);
    await vi.waitFor(() => expect(state.mails).toHaveLength(1));
    expect(state.mails[0]!.subject).toBe("Hesabına Google ile giriş bağlandı");
    await vi.waitFor(() =>
      expect(state.rpc).toContainEqual({ name: "retire_auth_session", args: { p_user: USER, p_session: SESSION } }),
    );
  });

  it("bağlama hataları Ayarlar'da: vazgeçmek sessiz, başka hesaptaki kimlik ayrı", async () => {
    const cancel = await callback(new Request("http://localhost/auth/callback?p=google&l=1&error=access_denied"));
    expect(cancel.headers.get("location")).toBe("http://localhost/ayarlar#giris-yontemleri");
    const taken = await callback(new Request("http://localhost/auth/callback?p=apple&l=1&error=server_error&error_code=identity_already_exists"));
    expect(taken.headers.get("location")).toBe("http://localhost/ayarlar?baglama=baska-hesap&saglayici=apple#giris-yontemleri");
    const bad = await callback(new Request("http://localhost/auth/callback?code=k&p=google&l=1"));
    expect(bad.headers.get("location")).toBe("http://localhost/ayarlar?baglama=olmadi&saglayici=google#giris-yontemleri");
  });

  it("sıradan Google girişi: yeni kimlik yoksa kayıt ve e-posta yok; next'e gider", async () => {
    state.exchange = {
      user: { id: USER, email: "elif@example.com", identities: [{ provider: "google", created_at: "2026-01-01T00:00:00Z" }] },
      accessToken: jwt({ session_id: NEW_SESSION }),
    };
    const response = await callback(new Request("http://localhost/auth/callback?code=k&p=google&next=%2Fogretmen"));
    expect(response.headers.get("location")).toBe("http://localhost/ogretmen");
    expect(state.tables.account_security_events ?? []).toEqual([]);
    expect(state.mails).toEqual([]);
  });

  it("aynı dönüş iki kez işlenirse haber bir kez", async () => {
    state.exchange = { user: freshUser(), accessToken: jwt({ session_id: NEW_SESSION }) };
    await callback(new Request("http://localhost/auth/callback?code=k&p=google&l=1"));
    await callback(new Request("http://localhost/auth/callback?code=k&p=google&l=1"));
    await vi.waitFor(() => expect(state.mails).toHaveLength(1));
    expect(state.tables.account_security_events).toHaveLength(1);
  });
});

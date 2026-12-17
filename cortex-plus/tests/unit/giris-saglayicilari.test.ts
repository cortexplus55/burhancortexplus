import { readFileSync } from "fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  parseSocialProvider,
  providerConsentLead,
  signInProviders,
  type AuthProviders,
  type SignInPlatform,
} from "@/lib/auth/sign-in-providers";
import { loadAuthProviders, parseAuthSettings, PROVIDER_SETTINGS_TTL_MS, resetAuthProvidersForTests } from "@/lib/auth/provider-settings";
import { APPLE_RELAY_LABEL, displayEmail, isAppleRelayEmail, maskEmail } from "@/lib/auth/apple-relay";
import { isDisposableEmail } from "@/lib/auth/email-policy";
import { resolveFullName } from "@/lib/auth/resolve-full-name";
import { APPLE_ONLY_NOTE, GOOGLE_ONLY_NOTE, oauthOnlyNote, oauthOnlyProvider } from "@/lib/auth/find-user";
import { cancelReturnPath, exchangeFailurePath, isProviderCancel, providerFailurePath } from "@/lib/auth/link-failure";
import {
  afterProviderSignIn,
  shouldClaimUnverified,
  verifiedProviderIdentity,
  type ProviderSignInDeps,
  type ProviderUser,
} from "@/lib/auth/after-provider-sign-in";
import { canDiscardNewAccount, NEW_ACCOUNT_WINDOW_MS, newAccountNotice } from "@/lib/auth/new-account";
import { buildMobileConfig } from "@/lib/platform/mobile-config";
import { nativeAuthCallbackPath, nativeAuthRedirectTo } from "@/lib/platform/native-auth";
import { oauthCallbackPath } from "@/lib/auth/oauth-start";

/*
  Google ve Apple ile giriş / kayıt (10 Aralık 2026, G-1). Örnekler ders ve kişiden bağımsız.
*/

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

afterEach(() => {
  vi.restoreAllMocks();
  resetAuthProvidersForTests();
});

describe("hangi düğme, hangi sırayla (karar tablosu)", () => {
  const BOTH: AuthProviders = { google: true, apple: true };
  const GOOGLE: AuthProviders = { google: true, apple: false };
  const APPLE: AuthProviders = { google: false, apple: true };
  const NONE: AuthProviders = { google: false, apple: false };

  const rows: [SignInPlatform, AuthProviders | null, boolean, boolean, string[]][] = [
    // platform, Supabase'de açık, MOBILE_NATIVE_OAUTH, Google'ın reddettiği tarayıcı, beklenen
    ["web", BOTH, false, false, ["google", "apple"]],
    ["web", GOOGLE, false, false, ["google"]],
    ["web", APPLE, false, false, ["apple"]],
    ["web", NONE, false, false, []],
    ["web", null, false, false, ["google"]], // bilinmiyor: Google bugünkü gibi, Apple yok
    ["web", BOTH, false, true, ["apple"]], // Instagram: Google yok, Apple var
    ["web", GOOGLE, false, true, []],
    ["ios", BOTH, true, false, ["apple", "google"]],
    ["ios", GOOGLE, true, false, []], // App Store 4.8: Apple yoksa Google da yok
    ["ios", APPLE, true, false, ["apple"]],
    ["ios", null, true, false, []],
    ["ios", BOTH, false, false, []], // uygulama anahtarı kapalı
    ["android", BOTH, true, false, ["google", "apple"]],
    ["android", GOOGLE, true, false, ["google"]],
    ["android", APPLE, true, false, ["apple"]],
    ["android", null, true, false, ["google"]],
    ["android", BOTH, false, false, []],
  ];

  it.each(rows)("%s · %j · uygulama=%s · engelli=%s → %j", (platform, enabled, nativeOAuth, googleBlocked, expected) => {
    expect(signInProviders({ platform, enabled, nativeOAuth, googleBlocked })).toEqual(expected);
  });

  it("onay cümlesinin başı düğme sırasıyla", () => {
    expect(providerConsentLead(["google"])).toBe("Google ile");
    expect(providerConsentLead(["apple", "google"])).toBe("Apple ya da Google ile");
  });

  it("dönüşteki sağlayıcı işareti yalnız iki değer", () => {
    expect(parseSocialProvider("apple")).toBe("apple");
    expect(parseSocialProvider("google")).toBe("google");
    expect(parseSocialProvider("github")).toBeNull();
    expect(parseSocialProvider(null)).toBeNull();
  });
});

describe("Supabase'de açık sağlayıcılar (ayar ucu)", () => {
  const env = { NEXT_PUBLIC_SUPABASE_URL: "https://proj.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "pub" };
  const settings = (google: boolean, apple: boolean) =>
    new Response(JSON.stringify({ external: { google, apple, email: true }, disable_signup: false }));

  it("cevaptan iki sağlayıcı; biçim tutmazsa null", () => {
    expect(parseAuthSettings({ external: { google: true, apple: false } })).toEqual({ google: true, apple: false });
    expect(parseAuthSettings({ external: { google: "yes" } })).toBeNull();
    expect(parseAuthSettings(null)).toBeNull();
  });

  it("genel anahtarla sorar, 5 dk saklar, düşerse son bilineni verir, hiç bilinmiyorsa null", async () => {
    const fetcher = vi.fn(async (_url: unknown, _init?: unknown) => settings(true, false));
    expect(await loadAuthProviders({ env, fetcher: fetcher as unknown as typeof fetch, now: 0 })).toEqual({ google: true, apple: false });
    expect(fetcher).toHaveBeenCalledWith(
      "https://proj.supabase.co/auth/v1/settings",
      expect.objectContaining({ headers: { apikey: "pub" } }),
    );
    // Önbellekte: ikinci kez sorulmaz.
    await loadAuthProviders({ env, fetcher: fetcher as unknown as typeof fetch, now: PROVIDER_SETTINGS_TTL_MS - 1 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    // Süre doldu, okuma düştü: son bilinen değer.
    const failing = vi.fn(async () => new Response("x", { status: 503 }));
    expect(await loadAuthProviders({ env, fetcher: failing as unknown as typeof fetch, now: PROVIDER_SETTINGS_TTL_MS + 1 })).toEqual({
      google: true,
      apple: false,
    });
    // Apple açıldı: yeni değer.
    const opened = vi.fn(async () => settings(true, true));
    expect(await loadAuthProviders({ env, fetcher: opened as unknown as typeof fetch, now: 3 * PROVIDER_SETTINGS_TTL_MS })).toEqual({
      google: true,
      apple: true,
    });
    resetAuthProvidersForTests();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await loadAuthProviders({ env, fetcher: failing as unknown as typeof fetch, now: 0 })).toBeNull();
    expect(await loadAuthProviders({ env: {}, fetcher: fetcher as unknown as typeof fetch, now: 0 })).toBeNull();
  });

  it("uygulamanın ayar cevabı sağlayıcıları taşır", () => {
    expect(buildMobileConfig("ios", "1.0", {}, { google: true, apple: true }).providers).toEqual({ google: true, apple: true });
    expect(buildMobileConfig("android", "1.0", {}).providers).toBeNull();
  });

  it("giriş ve kayıt sayfası durağan kalır: ayar sunucudan prop olarak gider", () => {
    for (const file of ["src/app/giris/page.tsx", "src/app/kayit/page.tsx"]) {
      const page = read(file);
      expect(page).toContain("await socialSignInConfig()");
      expect(page).not.toContain("force-dynamic");
    }
    // Veri önbelleği (no-store sayfayı dinamiğe çevirirdi).
    expect(read("src/lib/auth/provider-settings.ts")).toContain("next: { revalidate: PROVIDER_SETTINGS_FETCH_REVALIDATE_S }");
  });
});

describe("tek bileşen, başka düğme kodu yok", () => {
  it("giriş, kayıt ve ilk açılış aynı bileşeni kullanır; eski düğmeler silindi", () => {
    expect(read("src/app/giris/giris-inner.tsx")).toContain("<SocialSignInButtons");
    expect(read("src/app/kayit/signup-wizard.tsx")).toContain("<SocialSignInButtons");
    expect(read("src/components/native/first-run/native-first-run.tsx")).toContain('variant="first-run"');
    for (const gone of [
      "src/components/auth/native-social-sign-in.tsx",
      "src/components/auth/google-sign-in-button.tsx",
      "src/lib/auth/google-oauth.ts",
    ]) {
      expect(() => readFileSync(gone)).toThrow();
    }
  });
});

describe("dönüş adresleri", () => {
  it("web ve uygulama dönüşü sağlayıcı işaretini taşır; next yalnız site içi", () => {
    expect(oauthCallbackPath("/ogretmen", "apple")).toBe("/auth/callback?next=%2Fogretmen&p=apple");
    expect(oauthCallbackPath("https://evil.example", "google")).toBe("/auth/callback?next=%2Fogretmen&p=google");
    expect(nativeAuthRedirectTo("/kayit/tamamla", "apple")).toBe(
      "app.cortexplus.mobile://auth/callback?next=%2Fkayit%2Ftamamla&p=apple",
    );
    expect(nativeAuthCallbackPath("app.cortexplus.mobile://auth/callback?code=abc&next=%2Fogretmen&p=apple")).toBe(
      "/auth/callback?code=abc&next=%2Fogretmen&p=apple",
    );
  });

  it("vazgeçme hata değil: geldiği yüzeye sessizce döner", () => {
    expect(isProviderCancel(new URLSearchParams({ error: "access_denied" }))).toBe(true);
    expect(isProviderCancel(new URLSearchParams({ error: "server_error", error_description: "user_cancelled_authorize" }))).toBe(true);
    // Süresi dolmuş e-posta bağlantısı da access_denied taşır: vazgeçme değil.
    expect(isProviderCancel(new URLSearchParams({ error: "access_denied", error_code: "otp_expired" }))).toBe(false);
    expect(cancelReturnPath("/ogretmen")).toBe("/giris");
    expect(cancelReturnPath("/pay")).toBe("/giris?next=%2Fpay");
    expect(cancelReturnPath("/kayit/tamamla")).toBe("/kayit");
    expect(providerFailurePath(new URLSearchParams({ error: "access_denied" }), "/kayit/tamamla")).toBe("/kayit");
  });

  it("Google / Apple girişi yarım kaldıysa (anahtar kayboldu) dostça 'Tekrar dene'", () => {
    const missing = { code: "pkce_code_verifier_not_found", name: "AuthPKCECodeVerifierMissingError" };
    expect(exchangeFailurePath(missing, "/ogretmen", "apple")).toBe("/auth/auth-code-error?neden=giris-yarim&next=%2Fogretmen");
    // E-posta bağlantısı (işaret yok) bugünkü sayfada kalır.
    expect(exchangeFailurePath(missing, "/ogretmen")).toBe("/auth/auth-code-error?neden=baska-tarayici&next=%2Fogretmen");
    const page = read("src/app/auth/auth-code-error/page.tsx");
    expect(page).toContain('neden === "giris-yarim"');
    expect(page).toContain('primaryLabel="Tekrar dene"');
  });
});

describe("Apple'ın gizli e-postası", () => {
  const relay = "k9x2mq7vte@privaterelay.appleid.com";

  it("tek kullanımlık adres sayılmaz (yedek listede ve tabloda olsa da)", () => {
    expect(isAppleRelayEmail(relay)).toBe(true);
    expect(isDisposableEmail(relay)).toBe(false);
    expect(isDisposableEmail(relay, ["privaterelay.appleid.com"])).toBe(false);
    expect(isDisposableEmail("a@mailinator.com")).toBe(true);
    expect(read("src/app/api/auth/signup/route.ts")).toContain("!isAppleRelayEmail(email)");
  });

  it("ekranda ham gösterilmez", () => {
    expect(displayEmail(relay)).toBe(APPLE_RELAY_LABEL);
    expect(displayEmail("ogrenci@example.com")).toBe("ogrenci@example.com");
    expect(maskEmail(relay)).toBe(APPLE_RELAY_LABEL);
    expect(maskEmail("ogrenci@example.com")).toBe("og•••@example.com");
    expect(maskEmail("a@b.co")).toBe("a•••@b.co");
    expect(read("src/app/ayarlar/page.tsx")).toContain("displayEmail(user.email)");
    expect(read("src/components/profile/email-change-card.tsx")).toContain("displayEmail(email)");
  });

  it("adresin harfleri ad olmaz; ad yoksa boş (selam 'Merhaba')", () => {
    expect(resolveFullName("", { email: relay, user_metadata: {}, app_metadata: { provider: "apple" } })).toBe("");
    expect(resolveFullName("", { email: "deniz@icloud.com", user_metadata: {}, app_metadata: { provider: "apple" } })).toBe("");
    expect(resolveFullName("Deniz Kaya", { email: relay, app_metadata: { provider: "apple" } })).toBe("Deniz Kaya");
    // Google bugünkü gibi.
    expect(resolveFullName(undefined, { email: "ada.yilmaz@example.com", user_metadata: {} })).toBe("ada.yilmaz");
    expect(read("src/app/kayit/actions.ts")).toContain('if (fullName.length < 2 && !nameless(user))');
  });

  it("giriş yapmadan silme sayfası Apple'la gizleyene yol gösterir", () => {
    expect(read("src/app/hesap-silme/page.tsx")).toContain("Apple ile kayıt olduysan ve e-postanı gizlediysen: uygulamada Ayarlar → Hesabı sil.");
  });
});

describe("şifresiz hesap ipucu (Google ve Apple)", () => {
  it("yalnız Apple ile açılmış hesap 'Apple ile devam et' der", () => {
    expect(oauthOnlyProvider({ app_metadata: { providers: ["apple"] } })).toBe("apple");
    expect(oauthOnlyNote({ app_metadata: { providers: ["apple"] } })).toBe(APPLE_ONLY_NOTE);
    expect(oauthOnlyNote({ app_metadata: { providers: ["google"] } })).toBe(GOOGLE_ONLY_NOTE);
    expect(oauthOnlyNote({ app_metadata: { providers: ["apple", "email"] } })).toBeNull();
    expect(APPLE_ONLY_NOTE).toContain("«Apple ile devam et»");
    expect(read("src/app/sifremi-unuttum/page.tsx")).toContain('fetch("/api/auth/giris-ipucu"');
  });
});

describe("tek dönüş işlevi", () => {
  const baseUser = (overrides: Partial<ProviderUser> = {}): ProviderUser => ({
    id: "u1",
    email: "ogrenci@example.com",
    app_metadata: { email_unverified: true, providers: ["email", "apple"], provider: "email" },
    identities: [{ provider: "apple", identity_data: { email: "ogrenci@example.com", email_verified: "true" } }],
    ...overrides,
  });

  function deps(overrides: Partial<ProviderSignInDeps> = {}) {
    const calls: string[] = [];
    const value: ProviderSignInDeps = {
      claim: vi.fn(async () => void calls.push("claim")),
      revokeOthers: vi.fn(async () => void calls.push("revoke")),
      grantWelcome: vi.fn(async () => void calls.push("welcome")),
      consentMissing: vi.fn(async () => {
        calls.push("consent");
        return false;
      }),
      ...overrides,
    };
    return { value, calls };
  }

  it("Apple bu adresi doğrulanmış veriyorsa doğrulanmamış hesap sahiplenilir (Google gibi)", async () => {
    expect(verifiedProviderIdentity(baseUser())).toBe("apple");
    const { value, calls } = deps();
    expect(await afterProviderSignIn(baseUser(), "/ogretmen", value)).toBe("/ogretmen");
    expect(calls).toEqual(["claim", "revoke", "welcome", "consent"]);
  });

  it("doğrulanmamış ya da başka adresli kimlik sahiplenmez", () => {
    expect(
      shouldClaimUnverified(
        baseUser({ identities: [{ provider: "apple", identity_data: { email: "ogrenci@example.com", email_verified: false } }] }),
      ),
    ).toBe(false);
    expect(
      shouldClaimUnverified(
        baseUser({ identities: [{ provider: "apple", identity_data: { email: "x@privaterelay.appleid.com", email_verified: true } }] }),
      ),
    ).toBe(false);
    expect(shouldClaimUnverified(baseUser({ app_metadata: { providers: ["email", "apple"] } }))).toBe(false);
    expect(
      shouldClaimUnverified(
        baseUser({ identities: [{ provider: "google", identity_data: { email: "OGRENCI@example.com", email_verified: true } }] }),
      ),
    ).toBe(true);
  });

  it("onayı eksik hesap onay ekranına; kayıt yüzeyinden gelen akış kendi yüküyle yazar", async () => {
    const missing = deps({ consentMissing: vi.fn(async () => true) });
    expect(await afterProviderSignIn(baseUser({ app_metadata: {} }), "/pay", missing.value)).toBe("/onay?next=%2Fpay");
    const signup = deps({ consentMissing: vi.fn(async () => true) });
    expect(await afterProviderSignIn(baseUser({ app_metadata: {} }), "/kayit/tamamla", signup.value)).toBe("/kayit/tamamla");
    expect(signup.value.consentMissing).not.toHaveBeenCalled();
  });

  it("hiçbir adım girişi durdurmaz", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = deps({
      claim: vi.fn(async () => {
        throw new Error("down");
      }),
      grantWelcome: vi.fn(async () => {
        throw new Error("down");
      }),
      consentMissing: vi.fn(async () => {
        throw new Error("down");
      }),
    });
    expect(await afterProviderSignIn(baseUser(), "/ogretmen", broken.value)).toBe("/ogretmen");
    expect(await afterProviderSignIn(null, "/ogretmen", broken.value)).toBe("/ogretmen");
  });

  it("dönüş ucu bu işlevi kullanır; sağlayıcı işaretiyle hata sayfası seçilir", () => {
    const route = read("src/app/auth/callback/route.ts");
    expect(route).toContain("afterProviderSignIn(");
    expect(route).toContain("exchangeFailurePath(error, next, provider)");
    expect(route).toContain("providerFailurePath(searchParams, next)");
  });
});

describe("girişte açılan yeni hesap", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const fresh = new Date(now - 60_000).toISOString();
  const user = (overrides: Record<string, unknown> = {}) => ({
    id: "u2",
    email: "yeni@example.com",
    created_at: fresh,
    app_metadata: { provider: "apple" },
    ...overrides,
  });

  it("onay ekranı bilgisi: sağlayıcıyla açılmış, 15 dakikadan yeni, onay satırı yok", () => {
    expect(newAccountNotice(user(), [], now)).toEqual({ provider: "apple", email: "ye•••@example.com" });
    expect(newAccountNotice(user({ app_metadata: { provider: "email" } }), [], now)).toBeNull();
    expect(newAccountNotice(user({ created_at: new Date(now - NEW_ACCOUNT_WINDOW_MS - 1).toISOString() }), [], now)).toBeNull();
    expect(newAccountNotice(user(), [{ consent_type: "kvkk_aydinlatma", version: "x" }], now)).toBeNull();
    expect(newAccountNotice(user(), null, now)).toBeNull();
  });

  function fakeService(counts: Record<string, number | "error">) {
    return {
      from(table: string) {
        const query = {
          select: () => query,
          eq: () => query,
          neq: () => query,
          then(resolve: (value: unknown) => void) {
            const value = counts[table];
            resolve(value === "error" ? { count: null, error: { message: "x" } } : { count: value ?? 0, error: null });
          },
        };
        return query;
      },
    } as never;
  }

  it("boş hesap silinebilir; bir koşul tutmazsa ya da okunamazsa silinmez", async () => {
    expect(await canDiscardNewAccount(fakeService({}), user(), now)).toEqual({ ok: true });
    expect(await canDiscardNewAccount(fakeService({ consent_records: 1 }), user(), now)).toMatchObject({ ok: false, reason: "has_consent" });
    expect(await canDiscardNewAccount(fakeService({ exam_preps: 1 }), user(), now)).toMatchObject({ ok: false, reason: "has_prep" });
    expect(await canDiscardNewAccount(fakeService({ payments: 1 }), user(), now)).toMatchObject({ ok: false, reason: "has_payment" });
    expect(await canDiscardNewAccount(fakeService({ credit_ledger: 2 }), user(), now)).toMatchObject({
      ok: false,
      reason: "has_credit_activity",
    });
    expect(await canDiscardNewAccount(fakeService({ exam_preps: "error" }), user(), now)).toMatchObject({ ok: false, reason: "read_failed" });
    expect(await canDiscardNewAccount(fakeService({ payments: "error" }), user(), now)).toMatchObject({ ok: false });
    expect(
      await canDiscardNewAccount(fakeService({}), user({ created_at: new Date(now - 20 * 60_000).toISOString() }), now),
    ).toMatchObject({ ok: false, reason: "not_new" });
    expect(await canDiscardNewAccount(fakeService({}), user({ app_metadata: { provider: "email" } }), now)).toMatchObject({ ok: false });
  });
});

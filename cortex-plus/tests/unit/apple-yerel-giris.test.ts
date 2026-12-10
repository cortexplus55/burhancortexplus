import { readFileSync } from "fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
  iPhone'da yerel Apple girişi (10 Aralık 2026, G-2): girişten sonraki sunucu ucu (köken, kimlik, ad bir kez, yönlenme),
  Apple adının temizlenmesi, ayar anahtarı ve iPhone dosyaları. Supabase ve ortak dönüş işlevi sahte.
*/

const state = vi.hoisted(() => ({
  user: null as Record<string, unknown> | null,
  profileName: "" as string | null,
  updateUser: vi.fn(),
  profileUpdate: vi.fn(),
  after: vi.fn(async (_user: unknown, next: string) => next),
}));

vi.mock("@/lib/api/guards", () => ({ guestLimit: async () => null }));
vi.mock("@/lib/auth/after-provider-sign-in", () => ({
  afterProviderSignIn: state.after,
  providerSignInDeps: () => ({}),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => ({}),
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: state.user } }),
      updateUser: async (input: { data: Record<string, unknown> }) => {
        state.updateUser(input);
        return { data: { user: { ...state.user, user_metadata: input.data } }, error: null };
      },
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { full_name: state.profileName } }) }) }),
      update: (values: Record<string, unknown>) => ({
        eq: async () => {
          state.profileUpdate(values);
          return { error: null };
        },
      }),
    }),
  }),
}));

import { POST } from "@/app/api/auth/provider-session/route";
import { APPLE_NAME_PART_MAX, appleName, cleanAppleNamePart, hasAccountName } from "@/lib/auth/apple-name";
import { buildMobileConfig } from "@/lib/platform/mobile-config";
import { socialSignInConfig } from "@/lib/auth/sign-in-surface";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const appleUser = (metadata: Record<string, unknown> = {}) => ({
  id: "u-1",
  email: "abc@privaterelay.appleid.com",
  user_metadata: metadata,
  app_metadata: { provider: "apple" },
  identities: [{ provider: "apple", identity_data: { email: "abc@privaterelay.appleid.com", email_verified: true } }],
});

function post(body: unknown, origin: string | null = "http://localhost") {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (origin) headers.origin = origin;
  return POST(new Request("http://localhost/api/auth/provider-session", { method: "POST", headers, body: JSON.stringify(body) }));
}

beforeEach(() => {
  state.user = appleUser();
  state.profileName = "";
  state.updateUser.mockReset();
  state.profileUpdate.mockReset();
  state.after.mockReset().mockImplementation(async (_user: unknown, next: string) => next);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Apple adı", () => {
  it("kontrol karakteri ve fazla boşluk temizlenir, parça en çok 60 karakter", () => {
    expect(cleanAppleNamePart("  El\u0000if \n ")).toBe("El if");
    expect(cleanAppleNamePart(42)).toBe("");
    expect(cleanAppleNamePart("a".repeat(90))).toHaveLength(APPLE_NAME_PART_MAX);
    expect(appleName("Elif", "Kaya")).toEqual({ fullName: "Elif Kaya", givenName: "Elif", familyName: "Kaya" });
    expect(appleName("", "Kaya")?.fullName).toBe("Kaya");
    expect(appleName("E", "")).toBeNull();
    expect(appleName(undefined, undefined)).toBeNull();
  });

  it("hesapta ad varsa (full_name ya da name) yazılmaz", () => {
    expect(hasAccountName({ full_name: "Ayşe Demir" })).toBe(true);
    expect(hasAccountName({ name: "Ayşe" })).toBe(true);
    expect(hasAccountName({ full_name: " " })).toBe(false);
    expect(hasAccountName(null)).toBe(false);
  });
});

describe("girişten sonraki uç", () => {
  it("köken yoksa ya da başka siteyse 403; dönüş işlevi çağrılmaz", async () => {
    expect((await post({ next: "/ogretmen" }, null)).status).toBe(403);
    expect((await post({ next: "/ogretmen" }, "https://kotu.example")).status).toBe(403);
    expect(state.after).not.toHaveBeenCalled();
  });

  it("uygulamanın kökeni kabul edilir", async () => {
    expect((await post({ next: "/ogretmen" }, "capacitor://localhost")).status).toBe(200);
    expect((await post({ next: "/ogretmen" }, "https://cortexplus.app")).status).toBe(200);
  });

  it("oturum yoksa 401; oturum bu sağlayıcıdan değilse 403", async () => {
    state.user = null;
    expect((await post({})).status).toBe(401);
    state.user = { ...appleUser(), identities: [{ provider: "email", identity_data: {} }] };
    const response = await post({ provider: "apple" });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "not_provider_session" });
  });

  it("bozuk gövde 400", async () => {
    expect((await post({ provider: "facebook" })).status).toBe(400);
    expect((await post({ next: "x".repeat(501) })).status).toBe(400);
  });

  it("ortak dönüş işlevinin yolunu verir; next güvenli yola çevrilir", async () => {
    state.after.mockResolvedValueOnce("/onay?next=%2Fkayit%2Ftamamla");
    const response = await post({ next: "/kayit/tamamla" });
    expect(await response.json()).toEqual({ redirect: "/onay?next=%2Fkayit%2Ftamamla" });
    expect(state.after.mock.calls[0]![1]).toBe("/kayit/tamamla");
    await post({ next: "//kotu.example" });
    expect(state.after.mock.calls[1]![1]).toBe("/ogretmen");
  });

  it("Apple'ın adı hesapta ad yoksa bir kez yazılır (oturum bilgisi ve profil)", async () => {
    await post({ givenName: "Elif", familyName: "Kaya" });
    expect(state.updateUser).toHaveBeenCalledWith({ data: { full_name: "Elif Kaya", given_name: "Elif", family_name: "Kaya" } });
    expect(state.profileUpdate).toHaveBeenCalledWith({ full_name: "Elif Kaya" });
    const passed = state.after.mock.calls[0]![0] as { user_metadata: Record<string, unknown> };
    expect(passed.user_metadata.full_name).toBe("Elif Kaya");
  });

  it("hesapta ad varsa üzerine yazılmaz; profilde ad varsa profil değişmez; ad gelmezse hiçbir şey yazılmaz", async () => {
    state.user = appleUser({ full_name: "Öğrencinin Kendi Adı" });
    await post({ givenName: "Elif", familyName: "Kaya" });
    expect(state.updateUser).not.toHaveBeenCalled();
    expect(state.profileUpdate).not.toHaveBeenCalled();

    state.user = appleUser();
    state.profileName = "Profildeki Ad";
    await post({ givenName: "Elif", familyName: "Kaya" });
    expect(state.updateUser).toHaveBeenCalledTimes(1);
    expect(state.profileUpdate).not.toHaveBeenCalled();

    state.updateUser.mockReset();
    await post({});
    expect(state.updateUser).not.toHaveBeenCalled();
  });

  it("Google oturumunda ad yazılmaz (Apple'a özgü)", async () => {
    state.user = { ...appleUser(), identities: [{ provider: "google", identity_data: {} }] };
    expect((await post({ provider: "google", givenName: "Elif" })).status).toBe(200);
    expect(state.updateUser).not.toHaveBeenCalled();
  });

  it("yetkilendirme kodu günlüğe yazılmaz", async () => {
    const logs = [vi.spyOn(console, "log"), vi.spyOn(console, "info"), vi.spyOn(console, "warn"), vi.spyOn(console, "error")];
    await post({ authorizationCode: "GIZLI-KOD-123" });
    for (const spy of logs) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain("GIZLI-KOD-123");
    }
  });

  it("rota dosyası yalnız POST ve dynamic dışa aktarır", () => {
    const source = read("src/app/api/auth/provider-session/route.ts");
    const exported = [...source.matchAll(/^export (?:async )?(?:const|function) (\w+)/gm)].map((match) => match[1]);
    expect(exported.sort()).toEqual(["POST", "dynamic"]);
  });
});

describe("ayar anahtarı", () => {
  it("MOBILE_APPLE_NATIVE yalnız 'on' iken açık; varsayılan kapalı", async () => {
    expect(buildMobileConfig("ios", "1.0.0", {}).appleNative).toBe(false);
    expect(buildMobileConfig("ios", "1.0.0", { MOBILE_APPLE_NATIVE: "on" }).appleNative).toBe(true);
    expect(buildMobileConfig("ios", "1.0.0", { MOBILE_APPLE_NATIVE: "1" }).appleNative).toBe(false);
    const env = { MOBILE_APPLE_NATIVE: "ON", NEXT_PUBLIC_SUPABASE_URL: "" };
    expect((await socialSignInConfig(env)).appleNative).toBe(true);
  });
});

describe("iPhone dosyaları", () => {
  const swift = read("ios/App/App/CortexDevicePlugin.swift");

  it("eklenti yöntemi kayıtlı; Apple'ın kendi sayfası ve nonce", () => {
    expect(swift).toContain('CAPPluginMethod(name: "signInWithApple", returnType: CAPPluginReturnPromise)');
    expect(swift).toContain("ASAuthorizationAppleIDProvider().createRequest()");
    expect(swift).toContain("request.nonce = nonce");
    expect(swift).toContain("controller.performRequests()");
    // Vazgeçmek hata değil; belirteç ve kod dize olarak döner; ad yalnız varsa.
    expect(swift).toContain('authError.code == .canceled');
    expect(swift).toContain('finishApple(["cancelled": true])');
    expect(swift).toContain('result["authorizationCode"] = code');
    expect(swift).toContain("credential.fullName?.givenName");
  });

  it("yetki dosyasında Apple ile giriş", () => {
    const entitlements = read("ios/App/App/App.entitlements");
    expect(entitlements).toContain("<key>com.apple.developer.applesignin</key>");
    expect(entitlements).toMatch(/applesignin<\/key>\s*<array>\s*<string>Default<\/string>/);
  });

  it("Android'e dokunulmadı (G-2 yalnız iPhone)", () => {
    const java = read("android/app/src/main/java/app/cortexplus/mobile/CortexDevicePlugin.java");
    expect(java).not.toContain("signInWithApple");
  });
});

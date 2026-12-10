import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { cortexDevice, nativePluginHasMethod, type AppleSignInResult } from "@/lib/platform/native-device";
import { getNativePlatform } from "@/lib/platform/native";

/**
 * iPhone'da yerel Apple girişi (10 Aralık 2026, G-2). Tarayıcı penceresi açılmaz: sistemin kendi Apple sayfası
 * (Face ID ile tek dokunuş) açılır, kimlik belirteci Supabase'e verilir (`signInWithIdToken`), oturum web görünümünün
 * çerezine yazılır. Girişten sonrası web'deki girişle aynı tek işlevden geçer (`/api/auth/provider-session` →
 * `after-provider-sign-in.ts`).
 *
 * Nonce (Supabase belgesi, "Sign in with Apple"): Apple'a ham nonce'un SHA-256 özeti (küçük harfli onaltılık) verilir,
 * Supabase'e ham hâli; Supabase özeti belirteçteki `nonce` ile karşılaştırır.
 *
 * Açılma koşulları: iPhone, `MOBILE_APPLE_NATIVE=on` (Supabase'de Apple sağlayıcısının "Client IDs" listesine uygulamanın
 * paket kimliği eklendikten sonra; ürün sahibinin işi) ve uygulamanın bu sürümü `signInWithApple` taşıyor. Biri eksikse
 * bugünkü güvenli pencere akışı (`startNativeOAuth`) çalışır.
 */

export const APPLE_NATIVE_METHOD = "signInWithApple";
export const APPLE_NATIVE_SCOPES = ["email", "fullName"] as const;
export const PROVIDER_SESSION_ENDPOINT = "/api/auth/provider-session";

export type AppleNativeOutcome = "redirected" | "cancelled" | "failed" | "unavailable";

/** Bu cihazda yerel Apple girişi kullanılabilir mi. */
export function appleNativeAvailable(appleNative: boolean | undefined): boolean {
  return Boolean(appleNative) && getNativePlatform() === "ios" && nativePluginHasMethod(APPLE_NATIVE_METHOD);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Ham nonce (32 rastgele bayt, onaltılık) ve Apple'a giden SHA-256 özeti. */
export async function createAppleNonce(): Promise<{ raw: string; hashed: string }> {
  const raw = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return { raw, hashed: toHex(new Uint8Array(digest)) };
}

/**
 * Akışın tamamı. "redirected": oturum açıldı ve sayfa yönleniyor (düğmeler kilitli kalır). Sunucu adımı düşerse
 * oturum yine açıktır: öğrenci `next`e gider (onay kapısı ve hoş geldin kredisi orada da tamamlanır).
 */
export async function startNativeApple(next: string, options: { link?: boolean } = {}): Promise<AppleNativeOutcome> {
  const device = await cortexDevice();
  if (!device?.signInWithApple) return "unavailable";
  const nonce = await createAppleNonce();
  let result: AppleSignInResult;
  try {
    result = await device.signInWithApple({ nonce: nonce.hashed, scopes: [...APPLE_NATIVE_SCOPES] });
  } catch {
    return "failed";
  }
  if (result.cancelled) return result.error === "busy" ? "failed" : "cancelled";
  if (!result.identityToken) return "failed";

  const supabase = createClient();
  // G-3: Ayarlar'dan bağlamada aynı belirteç bu hesaba bağlanır (`linkIdentity`, kimlik belirteciyle).
  const credentials = { provider: "apple" as const, token: result.identityToken, nonce: nonce.raw };
  const { error } = options.link
    ? await supabase.auth.linkIdentity(credentials)
    : await supabase.auth.signInWithIdToken(credentials);
  if (error) {
    console.warn("apple_native_sign_in_failed", { code: error.code ?? null, status: error.status ?? null });
    return "failed";
  }

  const safeNext = safeNextPath(next);
  let target = safeNext;
  try {
    const response = await fetch(PROVIDER_SESSION_ENDPOINT, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: "apple",
        next: safeNext,
        authorizationCode: result.authorizationCode,
        givenName: result.givenName,
        familyName: result.familyName,
      }),
    });
    const body = (await response.json().catch(() => null)) as { redirect?: unknown } | null;
    if (response.ok && typeof body?.redirect === "string") target = safeNextPath(body.redirect, safeNext);
  } catch {
    /* oturum açık; next'e gidilir */
  }
  window.location.assign(target);
  return "redirected";
}

/**
 * E-posta ya da Google dönüşünde bir şey ters gidince öğrencinin hangi
 * açıklamayı göreceği. Üç ayrı durum var ve üçü eskiden birbirine
 * karışıyordu:
 *
 * 1. Süresi dolmuş / kullanılmış e-posta bağlantısı. Supabase bunu
 *    `error=access_denied&error_code=otp_expired` ile geri gönderiyor.
 *    Geri dönüş rotası her `error`'u "Google ile giriş tamamlanmadı"
 *    sayıyordu; e-postadaki bağlantıya tıklayan öğrenci Google hatası
 *    görüyordu.
 * 2. Google (sağlayıcı) hatası ya da iptal.
 * 3. Bağlantı başka bir tarayıcıda açıldı. Oturum PKCE ile açılıyor:
 *    kodu takas edecek anahtar kaydın yapıldığı tarayıcının çerezinde.
 *    Bilgisayarda kayıt olup e-postayı telefonda açan öğrencide anahtar
 *    yok (`pkce_code_verifier_not_found`). Ama Supabase kodu ancak
 *    e-postayı doğruladıktan SONRA veriyor — yani adres doğrulandı,
 *    yalnızca bu tarayıcıda oturum açılamadı. "Bağlantının süresi
 *    dolmuş" demek yanlıştı.
 */

const EMAIL_LINK_CODES = /^(otp_|flow_state_|email_)/;

/**
 * Öğrencinin kendi vazgeçmesi (10 Aralık 2026): Google ya da Apple sayfasında "İptal" hata değildir. Sessizce geldiği
 * yüzeye döner (kayıttan geldiyse kayıt, değilse giriş); hata sayfası ya da bildirim yok.
 */
const CANCEL_ERRORS = new Set(["access_denied", "user_cancelled_authorize", "user_cancelled_login"]);

export function isProviderCancel(params: URLSearchParams): boolean {
  const error = params.get("error") ?? "";
  const description = params.get("error_description") ?? "";
  if (EMAIL_LINK_CODES.test(params.get("error_code") ?? "")) return false;
  return CANCEL_ERRORS.has(error) || /cancel/i.test(description);
}

/** Vazgeçen öğrencinin döneceği yüzey. */
export function cancelReturnPath(next: string): string {
  if (next.startsWith("/kayit")) return "/kayit";
  return next === "/ogretmen" ? "/giris" : `/giris?next=${encodeURIComponent(next)}`;
}

export function providerFailurePath(params: URLSearchParams, next = "/ogretmen"): string | null {
  const error = params.get("error");
  if (!error) return null;
  const code = params.get("error_code") ?? "";
  const description = params.get("error_description") ?? "";
  if (EMAIL_LINK_CODES.test(code) || /email link|otp/i.test(description)) {
    return "/auth/auth-code-error";
  }
  if (isProviderCancel(params)) return cancelReturnPath(next);
  // Faz 2 (madde 4): Google ile ilk girişte aynı kutunun başka yazımıyla açılmış bir hesap varsa veritabanının kanonik
  // e-posta kalkanı yeni hesabı açtırmaz; Supabase bunu "Database error saving new user" diye döndürür. Öğrenci
  // kilitlenmez: var olan hesabına giriş yapması söylenir.
  if (/database error (saving|creating) new user/i.test(description)) {
    return "/auth/auth-code-error?neden=hesap-var";
  }
  return "/auth/auth-code-error?neden=saglayici";
}

/**
 * Kod oturuma çevrilemedi. `provider` doluysa (dönüş adresindeki `?p=google|apple`) bu bir Google / Apple girişidir:
 * PKCE anahtarı kaybolduysa (uygulama arka planda kapatıldı, çerez gitti) e-posta bağlantısı sayfası yerine dostça
 * "Giriş tamamlanamadı · Tekrar dene" (10 Aralık 2026).
 */
export function exchangeFailurePath(
  error: { code?: string | null; name?: string | null } | null,
  next: string,
  provider: "google" | "apple" | null = null,
): string {
  if (provider) {
    return `/auth/auth-code-error?neden=giris-yarim&next=${encodeURIComponent(next)}`;
  }
  if (error?.code === "pkce_code_verifier_not_found" || error?.name === "AuthPKCECodeVerifierMissingError") {
    return `/auth/auth-code-error?neden=baska-tarayici&next=${encodeURIComponent(next)}`;
  }
  return "/auth/auth-code-error";
}

/**
 * Ayarlar'dan bağlamanın dönüşü (11 Aralık 2026, G-4). Sonuç Ayarlar'da tek satırla söylenir (`?baglama=`); vazgeçmek
 * hata değildir (sessizce Ayarlar).
 */
export function linkResultPath(result: "tamam" | "olmadi" | "baska-hesap" | "kapali" | "sinir", provider: "google" | "apple" | null): string {
  const params = new URLSearchParams({ baglama: result });
  if (provider) params.set("saglayici", provider);
  return `/ayarlar?${params.toString()}#giris-yontemleri`;
}

export function linkFailurePath(params: URLSearchParams, provider: "google" | "apple" | null): string | null {
  if (!params.get("error")) return null;
  if (isProviderCancel(params)) return "/ayarlar#giris-yontemleri";
  const code = params.get("error_code") ?? "";
  const description = params.get("error_description") ?? "";
  if (code === "identity_already_exists" || /already (been )?(linked|exists)|identity.*(exists|another user)/i.test(description)) {
    return linkResultPath("baska-hesap", provider);
  }
  if (code === "manual_linking_disabled" || /manual linking/i.test(description)) return linkResultPath("kapali", provider);
  return linkResultPath("olmadi", provider);
}

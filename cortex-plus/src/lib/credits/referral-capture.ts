/*
  Davet kodunun sekme belleği (11 Aralık 2026, L-3). Kayıt sihirbazı ve uygulamanın ilk açılış kaydı kodu buradan
  okur. Paylaşım kartının QR'ı ana sayfaya (`/?ref=<kod>`) gider: uygulamada ara katman kodu kayda taşır, web'de
  tanıtım sayfası kodu bu belleğe yazar; öğrenci "Ücretsiz dene"ye basınca kayıt aynı kodu okur. Çerez yok, sunucuya
  gitmez.
*/

export const REFERRAL_SESSION_KEY = "cortex-referral-code";

const CODE = /^[A-Za-z0-9_-]{4,40}$/;

/** Adresteki `ref` geçerli biçimdeyse sekme belleğine yazar; yazdığı kodu döndürür. */
export function captureReferralFromSearch(search: string): string | null {
  let code: string | null = null;
  try {
    code = new URLSearchParams(search).get("ref")?.trim() || null;
  } catch {
    return null;
  }
  if (!code || !CODE.test(code)) return null;
  try {
    window.sessionStorage.setItem(REFERRAL_SESSION_KEY, code);
  } catch {
    return null;
  }
  return code;
}

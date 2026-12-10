import { SOCIAL_PROVIDER_NAME, type SocialProvider } from "@/lib/auth/sign-in-providers";

/**
 * Güvenli elle bağlamanın metinleri (11 Aralık 2026, G-4). Ekran (Ayarlar → Giriş yöntemleri), uçların hata kodları,
 * e-postalar ve "Bu ben değilim" sayfası aynı dosyadan okur. Saf: sunucuda ve tarayıcıda kullanılır.
 */

export type ReauthMethod = "password" | "code";

/** Öğrencinin kullanabileceği doğrulama yolları (sunucu `reauth_required` cevabında gönderir). */
export type ReauthMethods = { password: boolean; code: boolean; emailHint: string | null };

/** Uçların hata kodları (gövdede `error`). */
export type AccountSecurityError =
  | "reauth_required"
  | "wrong_password"
  | "too_many"
  | "wrong_code"
  | "code_expired"
  | "no_code"
  | "code_limit"
  | "send_failed"
  | "linking_off"
  | "provider_off"
  | "already_linked"
  | "not_linked"
  | "last_method"
  | "daily_limit"
  | "recent_link_lock"
  | "unavailable"
  | "failed";

/** Bağlamadan sonra Ayarlar'a dönüşün sonucu (`?baglama=`). */
export type LinkResult = "tamam" | "olmadi" | "baska-hesap" | "kapali" | "sinir";

export const LINK_RESULTS: readonly LinkResult[] = ["tamam", "olmadi", "baska-hesap", "kapali", "sinir"];

export function parseLinkResult(value: string | null | undefined): LinkResult | null {
  return LINK_RESULTS.includes(value as LinkResult) ? (value as LinkResult) : null;
}

const name = (provider: SocialProvider) => SOCIAL_PROVIDER_NAME[provider];

export const ACCOUNT_SECURITY_COPY = {
  linkTitle: (provider: SocialProvider) => `${name(provider)} hesabını bağla`,
  linkLines: (provider: SocialProvider, emailHint: string | null) => [
    `Bağlayınca bu hesaba ${name(provider)} ile de girebilirsin. Hesabın, hazırlıkların ve kredin aynı kalır.`,
    `${name(provider)} sayfası açılacak; orada bağlamak istediğin hesabı seç.`,
    emailHint
      ? `Bağlantıdan sonra ${emailHint} adresine bilgi e-postası göndereceğiz.`
      : "Bağlantıdan sonra e-posta adresine bilgi göndereceğiz.",
  ],
  linkStart: "Devam et",
  redirecting: (provider: SocialProvider) => `${name(provider)} sayfası açılıyor…`,

  unlinkTitle: (provider: SocialProvider) => `${name(provider)} bağlantısı kaldırılsın mı?`,
  unlinkLines: (provider: SocialProvider) => [
    `Bundan sonra ${name(provider)} ile bu hesaba giremezsin.`,
    "Hesabın ve verilerin yerinde kalır; istediğin an yeniden bağlayabilirsin.",
    "Kaldırınca e-posta adresine bilgi göndereceğiz.",
  ],
  unlinkConfirm: "Bağlantıyı kaldır",
  unlinkPending: "Kaldırılıyor…",
  unlinked: (provider: SocialProvider) => `${name(provider)} bağlantısı kaldırıldı. E-postana bilgi gönderdik.`,

  reauthTitle: "Kimliğini doğrula",
  reauthWhy: "Giriş yöntemlerini değiştirmek hesabının güvenliğini etkiler; bu yüzden önce senin olduğunu doğruluyoruz.",
  passwordLead: "Bu hesabın şifresini gir. Şifren yalnız doğrulama için kullanılır.",
  passwordLabel: "Şifre",
  showPassword: "Şifreyi göster",
  hidePassword: "Şifreyi gizle",
  verify: "Doğrula ve devam et",
  passwordRequired: "Şifreni yaz.",
  codeRequired: "Gelen 6 haneli kodu yaz.",
  verifying: "Doğrulanıyor…",
  useCodeInstead: "Şifremi hatırlamıyorum, e-postama kod gönder",
  usePasswordInstead: "Şifreyle doğrula",
  codeLead: (emailHint: string | null) =>
    `Güvenliğin için ${emailHint ?? "e-posta adresine"} adresine 6 haneli bir kod göndereceğiz.`,
  sendCode: "Kodu gönder",
  sendingCode: "Gönderiliyor…",
  codeSent: (emailHint: string | null) =>
    `${emailHint ?? "E-posta adresine"} adresine 6 haneli bir kod gönderdik. Kod 10 dakika geçerli.`,
  codeLabel: "Doğrulama kodu",
  codeSpam: "Gelen kutunda göremiyorsan gereksiz (spam) klasörüne de bak.",
  resend: "Kodu yeniden gönder",
  resendIn: (seconds: number) => `Yeniden gönder (${seconds} sn)`,
  noMethod:
    "Bu hesapta doğrulama için şifre ya da e-posta yok. Çıkış yapıp yeniden giriş yap; girişten sonraki 10 dakika içinde bu işlemi doğrulama sormadan yapabilirsin.",
  verifiedAgain: "Doğrulama tamamlanamadı. Sayfayı yenileyip yeniden dene.",
  successLinkNote: "Bağlantı tamamlanınca bu sayfaya geri döneceksin.",
  cancel: "Vazgeç",
  close: "Kapat",
  ok: "Tamam",

  linkingOffNote: "Başka bir yöntem bağlamak şu an kapalı.",
  lastMethod: "Bu senin tek giriş yöntemin; kaldırmak için önce başka bir yöntem bağla.",
  lockTitle: "Biraz beklemen gerekiyor",
  lockBody: (newProvider: SocialProvider, untilText: string) =>
    `${name(newProvider)} hesabın yeni bağlandı. Güvenliğin için ${untilText} saatine kadar başka bir giriş yöntemini kaldıramazsın. Bu bekleme, hesabını ele geçiren birinin seni dışarıda bırakmasını önler.`,

  linkResult: (result: LinkResult, provider: SocialProvider | null): string => {
    const label = provider ? name(provider) : "Giriş yöntemi";
    switch (result) {
      case "tamam":
        return `${label} hesabın bağlandı. Artık ${label} ile de giriş yapabilirsin. E-postana bilgi gönderdik.`;
      case "baska-hesap":
        return `Bu ${label} hesabı başka bir Cortex Plus hesabında kullanılıyor. O hesaba ${label} ile girip Ayarlar → Giriş yöntemleri'nden bağlantıyı kaldır, sonra burada yeniden dene.`;
      case "kapali":
        return "Giriş yöntemi bağlamak şu an kapalı. Biraz sonra yeniden dene.";
      case "sinir":
        return ACCOUNT_SECURITY_ERROR.daily_limit;
      case "olmadi":
      default:
        return `${label} bağlantısı tamamlanamadı. Hiçbir şey değişmedi; yeniden deneyebilirsin.`;
    }
  },
} as const;

export const ACCOUNT_SECURITY_ERROR: Record<AccountSecurityError, string> = {
  reauth_required: "Devam etmek için kimliğini doğrula.",
  wrong_password: "Şifre yanlış. Yeniden dene ya da e-postana kod gönder.",
  too_many: "Kısa sürede çok fazla deneme oldu. Birkaç dakika sonra yeniden dene.",
  wrong_code: "Kod yanlış. Yeniden dene.",
  code_expired: "Kodun süresi doldu. Yeni bir kod gönder.",
  no_code: "Önce kodu gönder.",
  code_limit: "Kısa sürede çok fazla kod istendi. 15 dakika sonra yeniden dene.",
  send_failed: "Kodu şu an gönderemedik. Biraz sonra yeniden dene.",
  linking_off: "Giriş yöntemi bağlamak şu an kapalı.",
  provider_off: "Bu giriş yöntemi şu an kullanılamıyor.",
  already_linked: "Bu yöntem zaten hesabına bağlı.",
  not_linked: "Bu yöntem hesabına bağlı değil.",
  last_method: "Bu senin tek giriş yöntemin; kaldırmak için önce başka bir yöntem bağla.",
  daily_limit:
    "Bugün giriş yöntemlerinde 3 değişiklik yaptın. Güvenliğin için yeni bir değişikliği 24 saat sonra yapabilirsin.",
  recent_link_lock: "Yeni bağladığın yöntem nedeniyle şu an başka bir yöntemi kaldıramazsın.",
  unavailable: "Bu işlem şu an yapılamıyor. Biraz sonra yeniden dene.",
  failed: "Şu an yapılamadı. Hiçbir şey değişmedi; biraz sonra yeniden dene.",
};

export function wrongCodeMessage(remaining: number | null | undefined): string {
  if (typeof remaining === "number" && remaining > 0) return `Kod yanlış. ${remaining} deneme hakkın kaldı.`;
  if (remaining === 0) return "Kod yanlış ve deneme hakkın bitti. Yeni bir kod gönder.";
  return ACCOUNT_SECURITY_ERROR.wrong_code;
}

/** Hata koduna karşılık gelen öğrenci cümlesi; bilinmeyen kod genel cümleye düşer. */
export function accountSecurityMessage(error: unknown): string {
  return typeof error === "string" && error in ACCOUNT_SECURITY_ERROR
    ? ACCOUNT_SECURITY_ERROR[error as AccountSecurityError]
    : ACCOUNT_SECURITY_ERROR.failed;
}

/** İstanbul saatiyle "11 Aralık 21:05". */
export function istanbulDateTime(iso: string | number | Date): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export const UNDO_PAGE_COPY = {
  title: "Hesap güvenliği",
  linkedHeading: (provider: SocialProvider) => `Hesabına ${name(provider)} bağlandı`,
  unlinkedHeading: (provider: SocialProvider) => `Hesabından ${name(provider)} bağlantısı kaldırıldı`,
  when: (text: string) => `Zaman: ${text} (Türkiye saati)`,
  youDidIt: "Bunu sen yaptıysan hiçbir şey yapmana gerek yok; bu sayfayı kapatabilirsin.",
  linkedAction:
    "Sen yapmadıysan aşağıdaki düğme bu bağlantıyı kaldırır, hesabını bütün cihazlardan çıkarır ve destek ekibimize haber verir.",
  unlinkedAction:
    "Sen yapmadıysan aşağıdaki düğme hesabını bütün cihazlardan çıkarır ve destek ekibimize haber verir. Ardından şifreni yenile.",
  linkedButton: "Bu ben değilim, bağlantıyı kaldır",
  unlinkedButton: "Bu ben değilim, hesabımı koru",
  pending: "Hesabın korumaya alınıyor…",
  doneHeading: "Hesabın korumaya alındı",
  doneLinked: "Bağlantı kaldırıldı ve hesabın bütün cihazlardan çıkış yaptı. Destek ekibimize haber verdik.",
  doneUnlinked: "Hesabın bütün cihazlardan çıkış yaptı. Destek ekibimize haber verdik.",
  alreadyDone: "Bu bildirim için hesabın zaten korumaya alınmış.",
  nextSteps: [
    "Şifreni yenile: başka biri şifreni biliyor olabilir.",
    "Sonra yeniden giriş yap ve Ayarlar → Giriş yöntemleri'ni kontrol et.",
  ],
  resetPassword: "Şifremi yenile",
  signIn: "Giriş yap",
  invalidHeading: "Bu bağlantı kullanılamıyor",
  invalidBody:
    "Bağlantı geçersiz ya da süresi dolmuş (7 gün). Hesabında bilmediğin bir değişiklik varsa şifreni yenile ve bize yaz.",
  failed: "Şu an tamamlanamadı. Biraz sonra yeniden dene ya da cortexplus@cortexplus.app adresine yaz.",
  contact: "Bize yaz",
} as const;

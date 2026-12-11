import { SOCIAL_PROVIDER_NAME, type SocialProvider } from "@/lib/auth/sign-in-providers";
import { istanbulDateTime, UNDO_PAGE_COPY } from "@/lib/auth/account-security-copy";
import { REAUTH_CODE_SECONDS, UNDO_LINK_DAYS } from "@/lib/auth/account-security";
import type { EmailCategory } from "@/lib/notifications/dispatch-guard";
import {
  properName,
  renderMail,
  trimOrigin,
  type FooterVariant,
  type MailBlock,
  type RenderedMail,
} from "@/lib/email/templates/layout";

/*
  Hesap güvenliği e-postaları (11 Aralık 2026, G-4). Üçü de işlem e-postası: hesabın güvenliğiyle ilgili, bildirim
  tercihlerinden bağımsız gider, gece sessizliği yok (kod beklenirken gelmeli).

  - Bağlandı / kaldırıldı: ne oldu, ne zaman (Türkiye saati); "Bunu sen yaptıysan bir şey yapma"; birincil düğme
    "Bu ben değilim" sayfasına (imzalı, 7 gün). Gönderen adresi ve cihaz bilgisi yazılmaz (kişisel veri azaltma).
  - Doğrulama kodu: 6 hane, 10 dakika; kod konu satırında yazılmaz (kilit ekranında görünmesin).
*/

export const ACCOUNT_SECURITY_CATEGORY = "transactional" satisfies EmailCategory;
export const ACCOUNT_SECURITY_FOOTER = "transactional" satisfies FooterVariant;

export type IdentityChangeMailInput = {
  firstName: string | null;
  provider: SocialProvider;
  kind: "linked" | "unlinked";
  at: string;
  origin: string;
  /** İmzalı "Bu ben değilim" bağlantısı (tam adres). */
  undoUrl: string;
};

export function renderIdentityChangeMail(input: IdentityChangeMailInput): RenderedMail {
  const origin = trimOrigin(input.origin);
  const providerName = SOCIAL_PROVIDER_NAME[input.provider];
  const when = istanbulDateTime(input.at);
  const linked = input.kind === "linked";
  const blocks: MailBlock[] = [
    {
      type: "paragraph",
      text: linked
        ? `Cortex Plus hesabına ${providerName} ile giriş bağlandı. Artık bu hesaba ${providerName} ile de girilebilir.`
        : `Cortex Plus hesabından ${providerName} ile giriş kaldırıldı. Bu hesaba artık ${providerName} ile girilemez.`,
    },
    { type: "facts", items: [{ label: "Zaman", value: `${when} (Türkiye saati)` }] },
    { type: "paragraph", text: UNDO_PAGE_COPY.youDidIt },
    {
      type: "note",
      tone: "warm",
      lead: "Bunu sen yapmadıysan",
      text: linked
        ? `Aşağıdaki düğmeye dokun: bağlantıyı kaldırırız, hesabını bütün cihazlardan çıkarırız ve destek ekibimize haber veririz. Ardından şifreni yenile. Bağlantı ${UNDO_LINK_DAYS} gün geçerli.`
        : `Aşağıdaki düğmeye dokun: hesabını bütün cihazlardan çıkarırız ve destek ekibimize haber veririz. Ardından şifreni yenile. Bağlantı ${UNDO_LINK_DAYS} gün geçerli.`,
    },
  ];
  return renderMail({
    subject: linked ? `Hesabına ${providerName} ile giriş bağlandı` : `Hesabından ${providerName} ile giriş kaldırıldı`,
    preheader: linked
      ? `${when}: ${providerName} ile giriş eklendi. Sen yapmadıysan tek dokunuşla geri al.`
      : `${when}: ${providerName} ile giriş kaldırıldı. Sen yapmadıysan hesabını koru.`,
    kicker: "Hesap güvenliği",
    headline: linked ? `${providerName} ile giriş eklendi` : `${providerName} ile giriş kaldırıldı`,
    greetingName: properName(input.firstName),
    blocks,
    cta: { label: "Bu ben değilim", href: input.undoUrl },
    secondary: { label: "Giriş yöntemlerini gör", href: `${origin}/ayarlar#giris-yontemleri` },
    footer: { variant: "transactional" },
  });
}

export type ReauthCodeMailInput = {
  firstName: string | null;
  code: string;
  origin: string;
};

export function renderReauthCodeMail(input: ReauthCodeMailInput): RenderedMail {
  const origin = trimOrigin(input.origin);
  const minutes = Math.round(REAUTH_CODE_SECONDS / 60);
  const spaced = `${input.code.slice(0, 3)} ${input.code.slice(3)}`;
  return renderMail({
    subject: "Cortex Plus doğrulama kodun",
    preheader: `Giriş yöntemlerini değiştirmek için doğrulama kodu. ${minutes} dakika geçerli.`,
    kicker: "Hesap güvenliği",
    headline: "Doğrulama kodun",
    greetingName: properName(input.firstName),
    blocks: [
      {
        type: "paragraph",
        text: "Ayarlar → Giriş yöntemleri'nde bir değişiklik yapmak için kimliğini doğruluyorsun. Kodu açık olan ekrana yaz.",
      },
      { type: "stats", items: [{ value: spaced, label: `${minutes} dakika geçerli` }] },
      {
        type: "note",
        tone: "warm",
        lead: "Bu isteği sen yapmadıysan",
        text: "Kodu kimseyle paylaşma ve bu e-postayı yok say; kod olmadan hiçbir şey değişmez. Başka biri şifreni biliyor olabilir: şifreni yenile.",
      },
    ],
    cta: { label: "Giriş yöntemlerine dön", href: `${origin}/ayarlar#giris-yontemleri` },
    secondary: { label: "Şifremi yenile", href: `${origin}/sifremi-unuttum` },
    footer: { variant: "transactional" },
  });
}

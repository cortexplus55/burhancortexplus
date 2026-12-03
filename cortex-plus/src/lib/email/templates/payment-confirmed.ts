import { longDate } from "@/lib/email/lifecycle-templates";
import { formatTry } from "@/lib/format";
import type { EmailCategory } from "@/lib/notifications/dispatch-guard";
import {
  properName,
  renderMail,
  subjectPart,
  trimOrigin,
  type FooterVariant,
  type MailBlock,
  type RenderedMail,
} from "@/lib/email/templates/layout";

/*
  Ödeme onayı (işlem e-postası): PayTR geri çağrısı ödemeyi kesinleştirince, hakkın sahibine (veli ödemesinde
  öğrenciye). Otomatik yenileme yok (`AUTO_RENEW_SUPPORTED = false`): bitişten 3 gün önce ve son gün hatırlatılır
  (`plan-notice-mails.ts`). Tutar kuruştan, tarih Türkiye saatiyle.
*/

export const TEMPLATE_KEY = "payment_confirmed" as const;
export const TEMPLATE_CATEGORY = "transactional" satisfies EmailCategory;
export const TEMPLATE_FOOTER = "transactional" satisfies FooterVariant;

export type PaymentConfirmedKind = "plus_monthly" | "plus_weekly" | "plus_yearly" | "sigma" | "addon";

export type PaymentConfirmedInput = {
  firstName: string | null;
  planName: string;
  kind: PaymentConfirmedKind;
  amountKurus: number;
  /** Dönemin bittiği an (ISO); Ek Kredi'de yok. */
  periodEnd: string | null;
  /**
   * Hesaba yazılan kredi (3 Aralık 2026, Merkezi Kredi): pakette Paket Kredisi, Ek Kredi'de satın alınan miktar. Adet
   * vaadi ("~200 ders") yazılmaz; yalnız kredi.
   */
  credits?: number | null;
  benefits: string[];
  parentPaid: boolean;
  origin: string;
};

export const AUTO_RENEW_LINE = "Otomatik çekim yapılmaz: dönem bitmeden 3 gün önce ve son gün hatırlatırız.";
export const ADDON_AUTO_RENEW_LINE = "Otomatik çekim yapılmaz; bu tek seferlik bir ödemeydi.";
export const FREE_REVIEW_LINE =
  "Tekrarların ücretsiz: açılmış içerikleri, kayıtlı belgelerini ve Sınav Radyosu'nu açmak krediden düşmez.";
export const PARENT_PAID_LINE = "Velinin ödemesiyle tanımlandı.";

/** "600 Paket Kredisi" / "200 Ek Kredi". */
export function purchaseCreditLabel(kind: PaymentConfirmedKind, credits: number | null | undefined): string | null {
  if (!credits || credits <= 0) return null;
  return `${Math.trunc(credits).toLocaleString("tr-TR")} ${kind === "addon" ? "Ek Kredi" : "Paket Kredisi"}`;
}

export function renderPaymentConfirmed(input: PaymentConfirmedInput): RenderedMail {
  const origin = trimOrigin(input.origin);
  const name = properName(input.firstName);
  const planName = subjectPart(input.planName, 60) || "Plus";
  const addon = input.kind === "addon";
  const creditText = purchaseCreditLabel(input.kind, input.credits);
  const subject = addon
    ? `${creditText ?? "Ek Kredin"} hesabına eklendi`
    : creditText
      ? `${planName} paketin aktif: ${creditText} hesabında`
      : `${planName} paketin aktif`;
  const amount = Number.isFinite(input.amountKurus) ? `${formatTry(Math.max(0, Math.round(input.amountKurus)))} (KDV dahil)` : null;
  const end = addon ? null : longDate(input.periodEnd);
  const benefits = (input.benefits ?? []).map((line) => subjectPart(line, 160)).filter(Boolean).slice(0, 8);

  const facts = [
    { label: "Paket", value: planName },
    ...(creditText ? [{ label: "Kredi", value: creditText }] : []),
    ...(amount ? [{ label: "Tutar", value: amount }] : []),
    ...(end ? [{ label: "Dönem sonu", value: end }] : []),
  ];

  const blocks: MailBlock[] = [
    {
      type: "paragraph",
      text: addon
        ? `Ödemen alındı; ${creditText ?? "Ek Kredin"} hesabına eklendi. Ek Kredi süresizdir; kaldığın yerden devam edebilirsin.`
        : `Ödemen alındı; ${creditText ?? "Paket Kredin"} hesabına tanımlandı. Her özellik krediyle açılır; paket bazlı kilit yok.`,
    },
    ...(input.parentPaid ? [{ type: "note", tone: "warm", text: PARENT_PAID_LINE } as const] : []),
    { type: "facts", items: facts },
    ...(benefits.length ? [{ type: "heading", text: "Kredin nasıl kullanılır" } as const, { type: "list", items: benefits } as const] : []),
    { type: "paragraph", text: addon ? ADDON_AUTO_RENEW_LINE : AUTO_RENEW_LINE },
    { type: "paragraph", text: FREE_REVIEW_LINE },
    ...(input.parentPaid
      ? []
      : [{ type: "paragraph", text: "Sözleşme örneğin ayrı bir e-postayla gelir; Ödemelerim sayfasından da görebilirsin." } as const]),
  ];

  return renderMail({
    subject,
    preheader: addon
      ? `${creditText ?? "Ek Kredin"} hemen kullanıma açık; süresizdir.`
      : `${planName} paketin aktif.${end ? ` Dönem sonu: ${end}.` : ""} Otomatik çekim yapılmaz.`,
    kicker: "Ödemen onaylandı",
    headline: addon ? "Ek Kredin hazır" : `${planName} paketin aktif`,
    greetingName: name,
    blocks,
    cta: { label: "Çalışmaya devam et", href: `${origin}/deneme-sinavlari` },
    secondary: input.parentPaid ? null : { label: "Ödemelerim", href: `${origin}/odemeler` },
    footer: { variant: "transactional" },
  });
}

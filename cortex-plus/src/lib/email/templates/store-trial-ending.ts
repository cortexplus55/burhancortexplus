import { STORE_TRIAL_DAYS } from "@/lib/credits/config";
import { trialEndNotice } from "@/lib/billing/store-trial";
import type { EmailCategory } from "@/lib/notifications/dispatch-guard";
import { properName, renderMail, trimOrigin, type FooterVariant, type MailBlock, type RenderedMail } from "@/lib/email/templates/layout";

/*
  Mağaza denemesinin bitiş hatırlatması (11 Aralık 2026, L-2): hizmet bildirimi (işlem e-postası; izin istemez, çıkış
  bağlantısı yok). Bitişten ~24 saat önce bir kez (`trial_end_24h:<abonelik>`); gece 22:00–08:00 gönderilmez (iş bu
  saatlerde koşmaz). Mağaza deneme bitince aylık ücreti alır: iptalin yolu açıkça yazılır.
*/

export const TEMPLATE_KEY = "store_trial_ending" as const;
export const TEMPLATE_CATEGORY = "transactional" satisfies EmailCategory;
export const TEMPLATE_FOOTER = "transactional" satisfies FooterVariant;

export type StoreTrialEndingInput = {
  firstName: string | null;
  /** Denemenin bittiği an (ISO). */
  endsAt: string;
  /** Plus aylık fiyatı (kuruş); okunamadıysa null (fiyat yazılmaz). */
  priceKurus: number | null;
  origin: string;
};

export function renderStoreTrialEnding(input: StoreTrialEndingInput): RenderedMail {
  const origin = trimOrigin(input.origin);
  const notice = trialEndNotice(input.endsAt, input.priceKurus);
  const blocks: MailBlock[] = [
    { type: "paragraph", text: notice.body },
    {
      type: "note",
      text: "İptal App Store ya da Google Play'in abonelik ayarlarından yapılır; uygulamadaki Abonelik sayfasında mağazanın abonelik bağlantısı var.",
    },
  ];
  return renderMail({
    subject: notice.title,
    preheader: `${STORE_TRIAL_DAYS} günlük Plus denemen yarın bitiyor.`,
    kicker: "Plus denemesi",
    headline: notice.title,
    greetingName: properName(input.firstName),
    blocks,
    cta: { label: "Aboneliği gör", href: `${origin}/pay` },
    footer: { variant: "transactional" },
  });
}

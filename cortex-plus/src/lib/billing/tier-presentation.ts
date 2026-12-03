import type { Audience } from "@/lib/billing/entitlements";
import { periodLabel, type PeriodKind } from "@/lib/credits/period";
import { formatDate } from "@/lib/format";

import { WELCOME_CREDITS, creditLabel } from "@/lib/credits/config";
import { WELCOME_GIFT } from "@/lib/billing/free-tier-copy";
import { PLAN_MARKETING_COPY, WEEKLY_PLAN_NAME } from "@/lib/marketing/plan-copy";

/**
 * Fiyat, profil ve kabuk aynı cümleleri buradan okur. Merkezi Kredi (3 Aralık 2026): paket metni adet vaadi taşımaz
 * ("ayda ~N ders" yazılmaz) ve paket bazlı özellik kilidi yoktur; paketler Paket Kredisi miktarıyla ayrılır.
 */

export const BENEFITS_LEAD = "Ücretsiz plandaki her şey ve:";

/** Haftalık Plus — ana sayfa ve /fiyatlandirma aynı adı kullanır. */
export const WEEKLY_PLUS_PLAN_NAME = WEEKLY_PLAN_NAME;

/** Kayıtsız sütunun görünen adı. Eski "Misafir" yanıltıyordu: gidecek yer yoktu. */
export const GUEST_PREVIEW_COLUMN = "Ön İzleme (Kayıtsız)";
export const GUEST_PREVIEW_OPEN = "Açık (Ön izleme)";
export const GUEST_PREVIEW_HREF = "/ornek";
export const GUEST_PREVIEW_CTA = "👀 Kayıt Olmadan Örnek Dersi Gör";

/** Paketin kredisi tek satır: "Ayda 600 Kredi" ya da "Haftada 350 Kredi". Sayı paketin Paket Kredisi. */
export function allowanceWorkLine(allowance: number, per: "ay" | "hafta" = "ay"): string {
  return `${per === "ay" ? "Ayda" : "Haftada"} ${creditLabel(allowance)}`;
}

const EXTRA_CREDIT_LINE = "Kredin yetmezse süresiz Ek Kredi alabilirsin";
const RENEW_LINE = "Paket yenilenince Paket Kredin yenilenir";
const ALL_FEATURES_LINE = "Bütün özellikler açık; harcama kredinden düşer";

export function plusBenefitLines(): string[] {
  return [PLAN_MARKETING_COPY.plus.packageLine, ALL_FEATURES_LINE, RENEW_LINE, EXTRA_CREDIT_LINE];
}

export function sigmaBenefitLines(): string[] {
  return [
    PLAN_MARKETING_COPY.sigma.packageLine,
    "Yoğun çalışanlar için en yüksek kredi",
    ALL_FEATURES_LINE,
    EXTRA_CREDIT_LINE,
  ];
}

export function parentPlusBenefitLines(): string[] {
  return [
    "Kredi çocuğunun hesabına tanımlanır",
    PLAN_MARKETING_COPY.plus.packageLine,
    ALL_FEATURES_LINE,
    EXTRA_CREDIT_LINE,
  ];
}

export function parentSigmaBenefitLines(): string[] {
  return [
    "Kredi çocuğunun hesabına tanımlanır",
    PLAN_MARKETING_COPY.sigma.packageLine,
    "Yoğun çalışanlar için en yüksek kredi",
  ];
}

export type TierComparisonRow = {
  label: string;
  guest: string;
  free: string;
  plus: string;
  sigma: string;
};

const OPEN_WITH_CREDITS = "Kredin yettikçe açık";

/**
 * Misafirin de gördüğü karşılaştırma (Merkezi Kredi, 3 Aralık 2026). Paketler özellikle değil krediyle ayrılır:
 * "Plus'ta" ya da "Kapalı" hücresi yok. Sayılar `config.ts`'ten.
 */
export function tierComparisonRows(): TierComparisonRow[] {
  return [
    {
      label: "Kredi",
      guest: "—",
      free: `${creditLabel(WELCOME_CREDITS)} Hediye (bir kez)`,
      plus: PLAN_MARKETING_COPY.plus.periodLine,
      sigma: PLAN_MARKETING_COPY.sigma.periodLine,
    },
    {
      label: "Podcast, Video, Sözlü Sınav, Yazılı Deneme, Sınav Sabahı Kağıdı, Canlı Sesli Öğretmen",
      guest: "—",
      free: OPEN_WITH_CREDITS,
      plus: OPEN_WITH_CREDITS,
      sigma: OPEN_WITH_CREDITS,
    },
    {
      label: "Ders, kartlar, doğru/yanlış ve konu testi",
      guest: "—",
      free: OPEN_WITH_CREDITS,
      plus: OPEN_WITH_CREDITS,
      sigma: OPEN_WITH_CREDITS,
    },
    {
      label: "Açılmış içeriği tekrar açma",
      guest: "—",
      free: "0 Kredi",
      plus: "0 Kredi",
      sigma: "0 Kredi",
    },
    {
      label: "Üretim yarıda kalırsa",
      guest: "—",
      free: "Kredi otomatik iade",
      plus: "Kredi otomatik iade",
      sigma: "Kredi otomatik iade",
    },
    {
      label: "Süresiz Ek Kredi",
      guest: "—",
      free: "Alınabilir",
      plus: "Alınabilir",
      sigma: "Alınabilir",
    },
    // Paketin gerçek farkı kilit değil hız: hazır içerik yokken hızlı işlem yalnız ücretli pakette (`fastAllowedFor`).
    {
      label: "Hazır içerik yokken yazım",
      guest: "—",
      free: "Normal hız",
      plus: "Hızlı",
      sigma: "Hızlı",
    },
    {
      label: "Örnek ders",
      guest: GUEST_PREVIEW_OPEN,
      free: "Açık",
      plus: "Açık",
      sigma: "Açık",
    },
    {
      label: "İnteraktif simülasyonlar",
      guest: GUEST_PREVIEW_OPEN,
      free: "Açık",
      plus: "Açık",
      sigma: "Açık",
    },
    {
      label: "Paylaşılan düello",
      guest: GUEST_PREVIEW_OPEN,
      free: "Açık",
      plus: "Açık",
      sigma: "Açık",
    },
  ];
}

export type UpgradeChrome = {
  showBuyNav: boolean;
  showCampaignBanner: boolean;
  showChatUpgradeCard: boolean;
  showTopUp: boolean;
  badge: "Plus" | "Sigma" | null;
  planLabel: "Temel" | "Plus" | "Sigma" | null;
};

/** Kabuktaki Satın al / bant / sohbet kartı tek bakışta. */
export function upgradeChrome(audience: Audience): UpgradeChrome {
  const paid = audience === "plus" || audience === "sigma";
  return {
    showBuyNav: audience === "free",
    showCampaignBanner: audience === "free",
    showChatUpgradeCard: audience === "free",
    showTopUp: paid,
    badge: audience === "sigma" ? "Sigma" : audience === "plus" ? "Plus" : null,
    planLabel:
      audience === "free"
        ? "Temel"
        : audience === "plus"
          ? "Plus"
          : audience === "sigma"
            ? "Sigma"
            : null,
  };
}

/**
 * Cüzdan satırı yokken dönemin türü. Haftalık paket cüzdanda `weekly`
 * yazınca ekran onu gösterir; bu yalnızca varsayılan.
 */
export function defaultQuotaKind(audience: Audience): PeriodKind | null {
  if (audience === "guest") return null;
  if (audience === "free") return "daily";
  return "monthly";
}

export function quotaKindLabel(audience: Audience): string | null {
  const kind = defaultQuotaKind(audience);
  return kind ? periodLabel(kind) : null;
}

export function profilePlanView(account: {
  audience: Audience;
  resetsAtLabel: string;
  periodKind: PeriodKind;
  subscriptionPeriodEnd: string | null;
}): { label: string; hint: string; isPremium: boolean } | null {
  if (account.audience === "guest") return null;
  if (account.audience === "plus" || account.audience === "sigma") {
    const badge = account.audience === "sigma" ? "Sigma" : "Plus";
    const quotaName =
      account.periodKind === "weekly" ? "Haftalık Paket Kredisi" : "Aylık Paket Kredisi";
    const end = account.subscriptionPeriodEnd
      ? `Dönem ${formatDate(account.subscriptionPeriodEnd)} bitiyor`
      : quotaName;
    return {
      label: badge,
      hint: `${end} · Ek Kredi alabilirsin`,
      isPremium: true,
    };
  }
  // Merkezi Kredi (3 Aralık 2026): ücretsiz hesap sayaçla değil hoş geldin hediyesiyle; paket bazlı kilit yok.
  return {
    label: "Temel",
    hint: `Ücretsiz Başlangıç · ${WELCOME_GIFT} ile her özellik · paket ya da Ek Kredi alabilirsin`,
    isPremium: false,
  };
}

/**
 * Ücretsiz hesaptaki cüzdan bakiyesi (Merkezi Kredi, 3 Aralık 2026): kredi sayısıyla, adet vaadi olmadan. Bakiye
 * hediye, ödül ya da satın alınan Ek Kredi olabilir; hangisi olduğu yazılmaz.
 */
export function freeExtraLine(balance: number): string | null {
  if (!(balance > 0)) return null;
  return `Kredin: ${creditLabel(balance)}`;
}

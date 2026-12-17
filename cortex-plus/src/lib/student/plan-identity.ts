import type { StudentAccountContext } from "@/lib/student/account-context";

/**
 * Profil kapsülünün ve panelinin plan kimliği (13 Kasım 2026, ürün sahibinin tasarım tahtası).
 *
 * Plan renk dışında da okunur: halka + köşe işareti + etiket. Kurucu Sigma görünümündedir, etiketi KURUCU.
 * Sınav Haftası (plus-haftalik) Plus görünümündedir; etiket kalan günle ("Plus · 5 gün"). Kalan gün,
 * ödeme kesinleşince yazılan aboneliğin dönem sonundan hesaplanır. Ücretsiz önizlemedeki kurucu ücretsiz görünür.
 */
export type PlanKind = "free" | "plus" | "week" | "sigma" | "founder";

export type PlanIdentity = {
  kind: PlanKind;
  /** Görünüm ailesi: halka, zemin ve etiket rengi. */
  look: "free" | "plus" | "sigma";
  /** Etiket (CSS ile büyük harf). */
  label: string;
  /** Köşe işareti. */
  mark: "+" | "Σ" | null;
  daysLeft: number | null;
  /** Kapsülün erişilebilir adı: planı söyler. */
  aria: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function planDaysLeft(periodEnd: string | null | undefined, now: Date = new Date()): number | null {
  if (!periodEnd) return null;
  const end = Date.parse(periodEnd);
  if (!Number.isFinite(end)) return null;
  return Math.max(0, Math.ceil((end - now.getTime()) / DAY_MS));
}

/**
 * Paketlerin görünen adları (P8, 17 Aralık 2026, ürün sahibinin kararı; bayrak `ui.v2.plan`): Ücretsiz, Go (haftalık,
 * tek seferlik), Pro (eski Plus), Elite (eski Sigma). Yalnız ekrandaki ad değişir; plan kimlikleri, fiyat ve kredi aynı.
 */
export const PLAN_DISPLAY_NAMES = { free: "Ücretsiz", week: "Go", plus: "Pro", sigma: "Elite" } as const;
/** Ücretsizde üst çubuktaki zayıf hap. */
export const PLAN_UPGRADE_LABEL = "Pro'ya geç";

export function planIdentity(
  account: StudentAccountContext | undefined,
  now: Date = new Date(),
  options: { v2?: boolean } = {},
): PlanIdentity {
  if (options.v2) return planIdentityV2(account, now);
  if (account?.isAdmin) {
    return { kind: "founder", look: "sigma", label: "Kurucu", mark: "Σ", daysLeft: null, aria: "Profil, Kurucu" };
  }
  if (account?.isPremium) {
    if (account.subscriptionBadge === "Sigma") {
      return { kind: "sigma", look: "sigma", label: "Sigma", mark: "Σ", daysLeft: null, aria: "Profil, Sigma plan" };
    }
    if (account.planSlug === "plus-haftalik") {
      const days = planDaysLeft(account.subscriptionPeriodEnd, now);
      if (days !== null) {
        return {
          kind: "week",
          look: "plus",
          label: `Plus · ${days} gün`,
          mark: "+",
          daysLeft: days,
          aria: `Profil, Plus, ${days} gün kaldı`,
        };
      }
    }
    return { kind: "plus", look: "plus", label: "Plus", mark: "+", daysLeft: null, aria: "Profil, Plus plan" };
  }
  return { kind: "free", look: "free", label: "Ücretsiz", mark: null, daysLeft: null, aria: "Profil, Ücretsiz plan" };
}

/** Yeni adlarla aynı karar (görünüm aileleri aynı: Go ve Pro altın, Elite kırmızı). */
function planIdentityV2(account: StudentAccountContext | undefined, now: Date): PlanIdentity {
  const names = PLAN_DISPLAY_NAMES;
  if (account?.isAdmin) {
    return { kind: "founder", look: "sigma", label: "Kurucu", mark: "Σ", daysLeft: null, aria: "Profil, Kurucu" };
  }
  if (account?.isPremium) {
    if (account.subscriptionBadge === "Sigma") {
      return { kind: "sigma", look: "sigma", label: names.sigma, mark: "Σ", daysLeft: null, aria: `Profil, ${names.sigma} paket` };
    }
    if (account.planSlug === "plus-haftalik") {
      const days = planDaysLeft(account.subscriptionPeriodEnd, now);
      return {
        kind: "week",
        look: "plus",
        label: days !== null ? `${names.week} · ${days} gün` : names.week,
        mark: "+",
        daysLeft: days,
        aria: days !== null ? `Profil, ${names.week}, ${days} gün kaldı` : `Profil, ${names.week} paket`,
      };
    }
    return { kind: "plus", look: "plus", label: names.plus, mark: "+", daysLeft: null, aria: `Profil, ${names.plus} paket` };
  }
  return { kind: "free", look: "free", label: names.free, mark: null, daysLeft: null, aria: "Profil, Ücretsiz plan" };
}

import type { ActionCode } from "@/lib/env";
import {
  ACTION_FEATURE,
  FEATURE_LABELS,
  PLAN_CREDIT_GRANTS,
  REWARD_CREDITS,
  TOPUP_PACKS,
  creditLabel,
  type FeatureKey,
  type TopupPack,
} from "@/lib/credits/config";

/**
 * Merkezi Kredi'nin arayüz görünümü (3 Aralık 2026): üst çubuktaki gösterge, "Kredi & Kullanım" penceresi,
 * `/krediler` ve "Yetersiz Kredi" penceresi aynı saf işlevlerden okur. Ağ çağrısı yok; sunucuda da tarayıcıda da
 * çalışır. Tarife ve paketler `config.ts`'ten (tek kaynak).
 */

/** Cüzdanın iki havuzu (`GET /api/credits/wallet`). */
export type WalletSummary = {
  periodCredits: number;
  periodCreditsTotal: number;
  /** Paket Kredisi'nin bittiği an (ISO); paket yoksa ya da süresi geçtiyse null. */
  periodExpiresAt: string | null;
  bonusTopupCredits: number;
  totalCredits: number;
  /** Kurucu ve yönetici: kredi düşmez ("Ücretsiz gibi gör" açıkken değil). */
  unlimited: boolean;
  /** K4: Paket Kredisi havuzundaki kredi ücretsiz planın günlük kredisi (gece yarısı yenilenir). */
  freeDaily?: boolean;
  tariff?: import("@/lib/credits/config").CreditTariff;
};

/** Ham cüzdan satırı (`credit_wallets`); yeni sütunlar yoksa `null` döner. */
export type CreditWalletRow = {
  period_credits?: number | null;
  period_credits_total?: number | null;
  period_expires_at?: string | null;
  bonus_topup_credits?: number | null;
} | null;

function nonNegative(value: unknown): number {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? Math.max(0, Math.trunc(number)) : 0;
}

/**
 * Satırdan özet (`readCreditWallet` ile aynı kural): süresi geçmiş Paket Kredisi 0 gösterilir; SQL ilk kesintide 0'lar.
 * Satırda yeni sütunlar yoksa (göç uygulanmadan önceki önbellek) `null`: gösterge bakiyeyi kendisi okur.
 */
export function walletSummaryFromRow(
  row: CreditWalletRow,
  options: { unlimited?: boolean; now?: number } = {},
): WalletSummary | null {
  if (!row || (row.period_credits === undefined && row.bonus_topup_credits === undefined)) return null;
  const now = options.now ?? Date.now();
  const expiresAt = typeof row.period_expires_at === "string" ? row.period_expires_at : null;
  const expired = expiresAt !== null && Date.parse(expiresAt) <= now;
  const period = expired ? 0 : nonNegative(row.period_credits);
  const bonus = nonNegative(row.bonus_topup_credits);
  return {
    periodCredits: period,
    periodCreditsTotal: nonNegative(row.period_credits_total),
    periodExpiresAt: expired ? null : expiresAt,
    bonusTopupCredits: bonus,
    totalCredits: period + bonus,
    unlimited: options.unlimited === true,
  };
}

/** Göstergedeki sayı: "1.250". Kurucuda "Sınırsız". */
export function meterValue(summary: WalletSummary | null): string {
  if (!summary) return "–";
  if (summary.unlimited) return "Sınırsız";
  return summary.totalCredits.toLocaleString("tr-TR");
}

/** Ekran okuyucunun okuduğu ad. */
export function meterAriaLabel(summary: WalletSummary | null): string {
  if (!summary) return "Kredi bakiyen okunuyor. Kredi ve kullanımı aç";
  if (summary.unlimited) return "Kredi: sınırsız (kurucu hesabı). Kredi ve kullanımı aç";
  return `Kredi: ${creditLabel(summary.totalCredits)}. Kredi ve kullanımı aç`;
}

/** "5 Ocak 2027" (Türkiye saatiyle). */
export function creditDateLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", year: "numeric" }).format(date);
}

/** Harcama kuralı (Burhan'ın kararı): pencerede ve `/krediler`'de havuzların altında. */
export const SPENDING_ORDER_NOTE = "Harcama önce Paket Kredisi'nden, yetmezse Ek Kredi'den düşer. Paket Kredisi süresi dolunca sıfırlanır; Ek Kredi süresizdir.";

/** "Paket Kredisi (420 / 600 · Bitiş: 5 Ocak 2027)" satırının parçaları. */
export function periodPoolLine(summary: WalletSummary): { value: string; note: string } {
  if (summary.freeDaily) return freeDailyLine(summary);
  const date = creditDateLabel(summary.periodExpiresAt);
  if (!date) return { value: summary.periodCredits.toLocaleString("tr-TR"), note: "Etkin paket yok" };
  return {
    value: `${summary.periodCredits.toLocaleString("tr-TR")} / ${summary.periodCreditsTotal.toLocaleString("tr-TR")}`,
    note: `Bitiş: ${date}`,
  };
}

/** K4: "Bugün 3 / 5 kredi kaldı · yarın yenilenir" (günlük ücretsiz kredi; birikmez). */
export function freeDailyLine(summary: Pick<WalletSummary, "periodCredits" | "periodCreditsTotal">): { value: string; note: string } {
  return {
    value: `${summary.periodCredits} / ${summary.periodCreditsTotal}`,
    note: `Bugün ${summary.periodCredits} / ${summary.periodCreditsTotal} kredi kaldı · yarın yenilenir`,
  };
}

/** Kredi kazanmanın yolu (davet; SQL `grant_referral_gift`, iki tarafa). */
export const REFERRAL_EARN_LINE = `Arkadaşını davet et: ikinize de ${REWARD_CREDITS.referral} Ek Kredi`;

/** "Ek Kredi (120 · Süresiz)". */
export function bonusPoolLine(summary: WalletSummary): { value: string; note: string } {
  return { value: summary.bonusTopupCredits.toLocaleString("tr-TR"), note: "Süresiz" };
}

// ---- Defter ------------------------------------------------------------------------------------------------------

/** Kredi & Kullanım penceresinin gösterdiği kayıt türleri (yeni sistem). */
export const LEDGER_ENTRY_TYPES = ["welcome_grant", "period_grant", "topup_grant", "debit", "refund", "period_expire"] as const;

export type LedgerRow = {
  id: string;
  created_at: string;
  entry_type: string;
  delta?: number | null;
  amount?: number | null;
  feature_key?: string | null;
  action_code?: string | null;
  idempotency_key?: string | null;
  reference_id?: string | null;
  metadata?: Record<string, unknown> | null;
};

export type PodcastMovement =
  | { state: "unconfirmed" | "reserved" | "checking" | "refunded" | "review" }
  | { state: "delivered"; episodeId: string };

export type LedgerEntryView = {
  podcast?: PodcastMovement;
  id: string;
  at: string;
  label: string;
  /** İşaretli tutar: harcamada eksi, yüklemede artı. */
  delta: number;
  tone: "spend" | "grant" | "refund" | "expire";
};

function shortFeatureLabel(label: string): string {
  return label.replace(/\s*\([^)]*\)\s*$/, "").trim();
}

/** Defterin özellik anahtarı (`feature_key` eylem kodu da olabilir; metadata `feature` önce). */
export function ledgerFeatureLabel(row: Pick<LedgerRow, "feature_key" | "action_code" | "metadata">): string | null {
  const meta = row.metadata ?? {};
  const candidates = [meta.feature, row.feature_key, row.action_code].filter((value): value is string => typeof value === "string" && value.length > 0);
  for (const key of candidates) {
    if (key === "document_upload") return "Belge yükleme";
    if (key in FEATURE_LABELS) return shortFeatureLabel(FEATURE_LABELS[key as FeatureKey]);
    const feature = ACTION_FEATURE[key as ActionCode];
    if (feature === "document_upload") return "Belge yükleme";
    if (feature) return shortFeatureLabel(FEATURE_LABELS[feature]);
  }
  return null;
}

function topupGrantLabel(row: LedgerRow): string {
  const key = String(row.idempotency_key ?? "");
  const meta = row.metadata ?? {};
  if (key.startsWith("paytr:") || typeof meta.merchant_oid === "string") return "Ek Kredi yüklendi";
  if (key.startsWith("referral")) return "Davet hediyesi";
  if (key.includes("clone")) return "Sınıfla paylaş ödülü";
  if (key.startsWith("question-report")) return "Hata bildirimi ödülü";
  if (key.startsWith("promo")) return "Kampanya kodu";
  return "Ek Kredi eklendi";
}

function periodGrantLabel(row: LedgerRow): string {
  const slug = typeof row.metadata?.plan === "string" ? row.metadata.plan : null;
  const plan = slug ? PLAN_CREDIT_GRANTS.find((item) => item.slug === slug) : null;
  return plan ? `${plan.name} · Paket Kredisi yenilendi` : "Paket Kredisi yenilendi";
}

/** Bir defter satırının öğrenciye dönük adı. */
export function ledgerEntryLabel(row: LedgerRow): string {
  switch (row.entry_type) {
    case "welcome_grant":
      return "Hoş geldin hediyesi";
    case "period_grant":
      return periodGrantLabel(row);
    case "topup_grant":
      return topupGrantLabel(row);
    case "period_expire":
      return "Paket süresi doldu";
    case "refund": {
      const feature = ledgerFeatureLabel(row);
      return feature ? `İade · ${feature}` : "İade";
    }
    case "debit":
      return ledgerFeatureLabel(row) ?? "Kredi kullanımı";
    default:
      return "Kredi hareketi";
  }
}

function toneOf(entryType: string): LedgerEntryView["tone"] {
  if (entryType === "debit") return "spend";
  if (entryType === "refund") return "refund";
  if (entryType === "period_expire") return "expire";
  return "grant";
}

/** Defter satırları → ekran satırları (yalnız yeni türler, en yeni önce, en çok 20). */
export function ledgerEntriesFromRows(rows: readonly LedgerRow[] | null | undefined, limit = 20): LedgerEntryView[] {
  const allowed = new Set<string>(LEDGER_ENTRY_TYPES);
  return (rows ?? [])
    .filter((row) => allowed.has(row.entry_type))
    .slice()
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, limit)
    .map((row) => ({
      id: row.id,
      at: row.created_at,
      label: ledgerEntryLabel(row),
      delta: Math.trunc(Number(row.delta ?? 0)) || 0,
      tone: toneOf(row.entry_type),
    }));
}

/** "+25 Kredi", "−5 Kredi", "0 Kredi". */
export function ledgerDeltaLabel(delta: number): string {
  if (delta > 0) return `+${creditLabel(delta)}`;
  if (delta < 0) return `−${creditLabel(-delta)}`;
  return creditLabel(0);
}

/** "3 Ara, 14:05" (Türkiye saatiyle). */
export function ledgerTimeLabel(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

// ---- Satın alma bağlantıları ---------------------------------------------------------------------------------------

/** Ödeme dönüşünün adresi: güvenli iç yol değilse yok sayılır. */
function returnQuery(returnTo: string | null | undefined): string {
  if (!returnTo || !returnTo.startsWith("/") || returnTo.startsWith("//") || returnTo.includes("://")) return "";
  return `&returnTo=${encodeURIComponent(returnTo)}`;
}

/** Ek Kredi paketinin satın alma bağlantısı: `/pay` paketi seçili açar, ödeme dönüşü `returnTo`ya. */
export function topupPurchaseHref(pack: Pick<TopupPack, "slug">, returnTo?: string | null): string {
  return `/pay?kredi=${encodeURIComponent(pack.slug)}${returnQuery(returnTo)}#ek-kredi`;
}

/** "Paketleri İncele". */
export function packagesHref(returnTo?: string | null): string {
  const query = returnQuery(returnTo);
  return query ? `/pay?${query.slice(1)}#paketler` : "/pay#paketler";
}

/** "200 Ek Kredi Al (₺199)". */
export function topupButtonLabel(pack: Pick<TopupPack, "credits" | "priceTry">): string {
  return `${pack.credits.toLocaleString("tr-TR")} Ek Kredi Al (₺${pack.priceTry.toLocaleString("tr-TR")})`;
}

/** Eksiği kapatan en küçük paket (yoksa en büyüğü). */
export function suggestedTopup(deficit: number): TopupPack {
  const sorted = [...TOPUP_PACKS].sort((a, b) => a.credits - b.credits);
  return sorted.find((pack) => pack.credits >= Math.max(0, deficit)) ?? sorted[sorted.length - 1]!;
}

/** `?kredi=` değerinin bilinen biçimi; başka her şey yok sayılır. */
export function topupFromParam(value: string | null | undefined): TopupPack | null {
  return TOPUP_PACKS.find((pack) => pack.slug === value) ?? null;
}

/*
  Cüzdan satırının iki havuzu (Merkezi Kredi, 3 Aralık 2026): Paket Kredisi (`period_credits`, süresi dolunca 0
  sayılır; SQL ilk işlemde sıfırlar) ve Ek Kredi (`bonus_topup_credits`, süresiz). Saf: yönetim sayfaları okur.
*/

export const WALLET_POOL_COLUMNS = "period_credits, period_expires_at, bonus_topup_credits";

export type WalletPools = { period: number; bonus: number; total: number; periodExpiresAt: string | null };

export function walletPools(row: unknown, now = Date.now()): WalletPools {
  const data = (Array.isArray(row) ? row[0] : row) as Record<string, unknown> | null | undefined;
  const expiresAt = typeof data?.period_expires_at === "string" ? data.period_expires_at : null;
  const expired = expiresAt !== null && Date.parse(expiresAt) <= now;
  const period = expired ? 0 : Math.max(0, Math.trunc(Number(data?.period_credits ?? 0) || 0));
  const bonus = Math.max(0, Math.trunc(Number(data?.bonus_topup_credits ?? 0) || 0));
  return { period, bonus, total: period + bonus, periodExpiresAt: expired ? null : expiresAt };
}

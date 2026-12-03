import { TOPUP_PACKS } from "@/lib/credits/config";
import { safeNextPath } from "@/lib/auth/safe-next-path";

/**
 * Ödeme başlatılabilen plan türleri (3 Aralık 2026, Merkezi Kredi). Saf; `create-token` ve ödeme dönüşü okur.
 *
 *   - `subscription`: Sınav Haftası, Plus, Sigma (Paket Kredisi; SQL `grant_period_credits`).
 *   - `topup`: tek seferlik, süresiz Ek Kredi; yalnız tek kaynaktaki paketler (`TOPUP_PACKS`, SQL `grant_topup_credits`).
 *
 * Eski tek seferlik satırlar (ek-kredi-50/150/400) göçte kapatıldı; etkin kalmış bilinmeyen bir tek seferlik satır da
 * satılmaz (`null`).
 */
export type PurchasableKind = "subscription" | "topup";

export type PurchasablePlan = {
  slug?: string | null;
  is_premium?: boolean | null;
  billing_period?: string | null;
  tier?: string | null;
};

export function purchasableKind(plan: PurchasablePlan): PurchasableKind | null {
  const slug = plan.slug ?? "";
  const oneTime = plan.billing_period === "one_time" || /^ek-kredi/.test(slug);
  if (oneTime) return !plan.is_premium && TOPUP_PACKS.some((pack) => pack.slug === slug) ? "topup" : null;
  const tier = (plan.tier ?? "").toLowerCase();
  if (plan.is_premium || tier === "plus" || tier === "sigma") return "subscription";
  return null;
}

/** Ödeme dönüşünün güvenli iç yolu; ödeme ve kredi sayfaları dönüş adresi olmaz. Geçersizse `null`. */
export function paymentReturnPath(raw: string | null | undefined): string | null {
  const path = safeNextPath(raw, "");
  if (!path) return null;
  if (path.startsWith("/pay") || path.startsWith("/odeme") || path.startsWith("/api/")) return null;
  return path;
}

/** PayTR başarılı dönüş adresi: tür (`tur=ek-kredi`) ve dönüş yolu (`donus=`) sorguda. */
export function paymentOkPath(input: { kind: PurchasableKind; forChild: boolean; returnTo?: string | null; credits?: number | null }): string {
  const params = new URLSearchParams();
  if (input.forChild) params.set("kaynak", "veli");
  if (input.kind === "topup") {
    params.set("tur", "ek-kredi");
    if (input.credits && input.credits > 0) params.set("miktar", String(Math.trunc(input.credits)));
  }
  const back = paymentReturnPath(input.returnTo);
  if (back) params.set("donus", back);
  const query = params.toString();
  return query ? `/odeme/basarili?${query}` : "/odeme/basarili";
}

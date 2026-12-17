/**
 * Ödeme güvenliği (G2, 17 Aralık 2026). Bütün kararlar saf; davranış `payment_guard_v2` bayrağı açıkken değişir.
 * Bayrak kapalıyken bugünkü davranış birebir aynı (varsayılan test modu "1", test ve SANDBOX ödemesi uygulanır,
 * tutar farkı yalnız günlüğe yazılır).
 *
 * Neden bayrak: canlıdaki PAYTR_TEST_MODE değeri oturumdan görülemiyor. Varsayılanı doğrudan "0"a çevirmek,
 * değer tanımsızsa satışı habersiz canlıya, "1" ise ödeme başlatmayı durdururdu. Burhan değeri doğrulayınca açar.
 */

export const PAYMENT_GUARD_FLAG = "payment_guard_v2";

/** RevenueCat SANDBOX olaylarını canlıda uygulatan bilinçli istisna (yalnız test için; varsayılan kapalı). */
export const REVENUECAT_ALLOW_SANDBOX_ENV = "REVENUECAT_ALLOW_SANDBOX";

export type PaytrTestMode = "0" | "1";

/**
 * PayTR test modu. Bayrak kapalıyken bugünkü kural: tanımsızsa "1" (test). Bayrak açıkken tanımsızsa "0" (canlı).
 * "0" dışındaki her açık değer test sayılır.
 */
export function resolvePaytrTestMode(raw: string | null | undefined, guard: boolean): PaytrTestMode {
  const value = raw?.trim();
  if (!value) return guard ? "0" : "1";
  return value === "0" ? "0" : "1";
}

/** Canlı ortam mı (Vercel production). */
export function isProductionRuntime(vercelEnv: string | null | undefined): boolean {
  return vercelEnv === "production";
}

/** Bayrak açık, canlıdayız ve test modu açık: ödeme başlatılmaz (Sentry'ye uyarı düşer). */
export function liveTestModeBlocked(input: { guard: boolean; vercelEnv: string | null | undefined; testMode: PaytrTestMode }): boolean {
  return input.guard && isProductionRuntime(input.vercelEnv) && input.testMode !== "0";
}

export type PaytrHoldReason = "test_mode" | "amount_mismatch";

/**
 * PayTR başarılı bildirimi kredi vermeden incelemeye mi düşer? Yalnız bayrak açıkken:
 * - canlıda `test_mode=1` gelen bildirim (test ödemesi gerçek kredi ve davet ödülü vermez),
 * - ödenen tutar kayıttaki tutardan azsa (taksit vade farkı yüzünden fazlası olağan).
 * Tutar okunamazsa tutmaz (bugünkü gibi); karar veritabanındaki fiyata göredir.
 */
export function paytrHoldReason(input: {
  guard: boolean;
  vercelEnv: string | null | undefined;
  status: string;
  testModeField: string | null | undefined;
  paidKurus: number | null;
  expectedKurus: number | null;
}): PaytrHoldReason | null {
  if (!input.guard || input.status !== "success") return null;
  if (isProductionRuntime(input.vercelEnv) && String(input.testModeField ?? "").trim() === "1") return "test_mode";
  const paid = input.paidKurus;
  const expected = input.expectedKurus;
  if (paid !== null && expected !== null && Number.isFinite(paid) && Number.isFinite(expected) && expected > 0 && paid < expected) {
    return "amount_mismatch";
  }
  return null;
}

/** RevenueCat SANDBOX olayı canlıda uygulanmaz, yalnız kaydedilir (bayrak açık ve istisna kapalıyken). */
export function revenueCatSandboxBlocked(input: {
  guard: boolean;
  vercelEnv: string | null | undefined;
  environment: string | null | undefined;
  allowSandbox: string | null | undefined;
}): boolean {
  if (!input.guard || !isProductionRuntime(input.vercelEnv)) return false;
  if (String(input.environment ?? "").toUpperCase() !== "SANDBOX") return false;
  return input.allowSandbox?.trim() !== "1";
}

/** Türkçe neden (yönetim ekranı). */
export const HOLD_REASON_LABEL: Record<PaytrHoldReason, string> = {
  test_mode: "Canlıda test ödemesi",
  amount_mismatch: "Ödenen tutar fiyattan az",
};

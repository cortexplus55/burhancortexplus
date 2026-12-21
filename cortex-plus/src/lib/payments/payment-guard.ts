/** Canlı ödeme için açık yapılandırma gerekir. */
export const PAYMENT_GUARD_FLAG = "payment_guard_v2";

export type PaytrTestMode = "0" | "1";

export function resolvePaytrTestMode(raw: string | null | undefined): PaytrTestMode {
  return raw?.trim() === "0" ? "0" : "1";
}

export function isProductionRuntime(vercelEnv: string | null | undefined): boolean {
  return vercelEnv === "production" || (!vercelEnv && process.env.NODE_ENV === "production");
}

export function liveTestModeBlocked(input: { vercelEnv: string | null | undefined; testMode: PaytrTestMode }): boolean {
  return isProductionRuntime(input.vercelEnv) ? input.testMode !== "0" : input.testMode === "0";
}

export type PaytrHoldReason = "test_mode" | "amount_mismatch" | "provider_mismatch";

export function paytrHoldReason(input: {
  status: string;
  testModeField: string | null | undefined;
  paidKurus: number | null;
  expectedKurus: number | null;
}): PaytrHoldReason | null {
  if (input.status !== "success") return null;
  if (input.testModeField != null && input.testModeField !== "0") return "test_mode";
  const paid = input.paidKurus;
  const expected = input.expectedKurus;
  if (paid === null || expected === null || !Number.isSafeInteger(paid) || !Number.isSafeInteger(expected)
      || expected <= 0 || paid < expected) return "amount_mismatch";
  return null;
}

/** Türkçe neden (yönetim ekranı). */
export const HOLD_REASON_LABEL: Record<PaytrHoldReason, string> = {
  test_mode: "Canlıda test ödemesi",
  amount_mismatch: "Sipariş tutarı doğrulanamadı",
  provider_mismatch: "Sağlayıcı kayıtları uyuşmuyor",
};

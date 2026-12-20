/**
 * Ödeme dönüşünde Plus tanımlandı mı (31 Ekim 2026).
 *
 * PayTR öğrenciyi `/odeme/basarili`ye hemen döndürüyor; Plus'ı asıl açan sunucu bildirimi
 * (`/api/payments/paytr/callback` → `finalize_paytr_payment`) ise 5-15 sn sonra gelebiliyor. O arada
 * öğrenci uygulamada "Ücretsiz" görüp paniğe kapılıyordu. Sayfa artık durumu yokluyor; karar bu
 * dosyada, istemci bileşeninden ayrı (sunucu sayfası `"use client"` modülünden fonksiyon çağırmaz).
 */

/** Yoklama aralığı: bildirim gelir gelmez görünsün, ama sunucuyu sele boğmasın. */
export const ACTIVATION_POLL_INTERVAL_MS = 1500;
/** Bu kadar beklenir; sonra sakin "banka onayı biraz uzadı" ekranı. Ödeme asla "başarısız" denmez. */
export const ACTIVATION_POLL_WINDOW_MS = 20_000;
/** Tek yoklama isteği takılırsa bırakılır, sıradaki dener. */
export const ACTIVATION_REQUEST_TIMEOUT_MS = 5000;
/** Kutlama görünsün diye uygulamaya geçmeden önceki kısa bekleme. */
export const ACTIVATION_REDIRECT_MS = 2600;
/**
 * "Bu ödeme" penceresi: ödeme satırı iFrame açılırken yazılıyor, PayTR oturumu kısa. Daha eski
 * satırlar (geçen ayın ödemesi) bu dönüşün kanıtı sayılmaz.
 */
export const RECENT_PAYMENT_WINDOW_MS = 2 * 60 * 60 * 1000;
/**
 * Öğrencinin uygulamadaki ana sayfası (`homePathForRole` ile aynı; eski `/dashboard` rotası yalnız
 * buraya yönlendirir).
 */
export const APP_HOME_PATH = "/ogretmen";
export const ACTIVATION_RETURN_PATH = "/odeme/basarili";

export type PaymentRowStatus = "pending" | "paid" | "failed" | "refunded";

/** Ödemenin türü (3 Aralık 2026, Merkezi Kredi): paket (Paket Kredisi) ya da tek seferlik Ek Kredi. */
export type PurchaseInfo =
  | { kind: "subscription"; credits: number | null; label: string }
  | { kind: "topup"; credits: number | null };

/** `GET /api/payments/status` cevabı. */
export type ActivationStatus = {
  /** Plus ya da Sigma şu an açık mı (`getUserEntitlements`). */
  plus: boolean;
  plan: string | null;
  badge: "Plus" | "Sigma" | null;
  /** Yalnız oturum sahibinin sorguladığı sipariş. Üyelik bilgisi ödeme kanıtı değildir. */
  payment: { orderId: string; status: PaymentRowStatus; forChild: boolean } | null;
  purchase: PurchaseInfo | null;
};

/** PayTR için generateMerchantOid ile üretilen biçim. Eksik ve tekrarlı parametreler geçersiz. */
export function parseOrderId(value: unknown): string | null {
  return typeof value === "string" && /^cp[0-9a-f]{28}$/.test(value) ? value : null;
}

export type PaymentRow = {
  merchant_oid: string;
  status: string;
  beneficiary_user_id: string | null;
  created_at: string;
  plan_id: string | null;
};

/** Kullanıcıya göre süzülen tek satırda sipariş, zaman aralığı ve durum birlikte doğrulanır. */
export function matchedPayment(
  row: PaymentRow | null,
  orderId: string | null,
  userId: string,
  nowMs: number,
): ActivationStatus["payment"] {
  if (!row || !orderId || row.merchant_oid !== orderId) return null;
  const age = nowMs - Date.parse(row.created_at);
  if (!Number.isFinite(age) || age < 0 || age > RECENT_PAYMENT_WINDOW_MS) return null;
  const status = row.status;
  if (status !== "paid" && status !== "failed" && status !== "refunded" && status !== "pending") return null;
  return { orderId, status, forChild: !!row.beneficiary_user_id && row.beneficiary_user_id !== userId };
}

/** Oturumu düşen öğrencinin giriş bağlantısı: girişten sonra aynı ekrana döner. */
export function activationLoginHref(returnPath: string = ACTIVATION_RETURN_PATH): string {
  return `/giris?next=${encodeURIComponent(returnPath)}`;
}

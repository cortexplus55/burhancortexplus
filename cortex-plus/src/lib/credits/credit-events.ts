/**
 * Merkezi Kredi (3 Aralık 2026): tarayıcı tarafındaki iki pencere olayı. Saf ve her yerden çağrılabilir (sunucuda
 * `window` yoksa hiçbir şey yapmaz).
 *
 *   - `cp:credits-changed`: kredi düşüren ya da yükleyen bir iş bitti; üst çubuktaki gösterge bakiyeyi yeniden okur.
 *     `detail.totalCredits` verilirse gösterge istek atmadan o değeri yazar.
 *   - `cp:insufficient-credits`: sunucu 402 `INSUFFICIENT_CREDITS` (eski istemcilerde `insufficient_credits`) döndü;
 *     "Yetersiz Kredi" penceresi `detail` ({required, available, deficit}) ile açılır.
 */

export const CREDITS_CHANGED_EVENT = "cp:credits-changed";
export const INSUFFICIENT_CREDITS_EVENT = "cp:insufficient-credits";

/** Yetersiz kredinin ayrıntısı (402 gövdesi). */
export type CreditShortfall = { required: number; available: number; deficit: number };

export type CreditsChangedDetail = { totalCredits?: number };

export type InsufficientCreditsDetail = Partial<CreditShortfall> & {
  /** İsteğe bağlı açıklama (ör. işin adı); yoksa pencere genel cümleyi yazar. */
  message?: string | null;
  /** Ödemeden sonra dönülecek sayfa (verilmezse pencerenin açıldığı sayfa). */
  returnPath?: string | null;
  /** K2: 402'yi döndüren adres (istek gözlemcisi yazar; daha ucuz yol önerisi için). */
  sourcePath?: string | null;
};

/**
 * Sayılar bilinmiyorken yetersiz kredinin tek cümlesi: 402 metni (`guards.ts`) ve üretim hatası ekranı
 * (`generation-failure.ts`) aynı cümleyi yazar. Paket kilidi, geri sayım ya da haftalık hak dili yok.
 */
export const INSUFFICIENT_CREDITS_LINE = "Bu işlem için yeterli kredin yok. Ek Kredi alabilir ya da bir paket seçebilirsin.";

/** 402 gövdesinin kodları: yeni ve eski. */
const INSUFFICIENT_CODES = new Set(["INSUFFICIENT_CREDITS", "insufficient_credits"]);

export function isInsufficientCreditsCode(code: unknown): boolean {
  return typeof code === "string" && INSUFFICIENT_CODES.has(code);
}

/** Gövde yetersiz kredi mi (`code` ya da eski istemcilerin `error` alanı). */
export function isInsufficientCreditsBody(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const row = body as { code?: unknown; error?: unknown };
  return isInsufficientCreditsCode(row.code) || isInsufficientCreditsCode(row.error);
}

function count(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  return Number.isFinite(number) ? Math.max(0, Math.trunc(number)) : null;
}

/** Gövdeden eksik tutar; sayılar yoksa `null` (pencere bakiyeyi kendisi okur). */
export function shortfallFromBody(body: unknown): CreditShortfall | null {
  if (!body || typeof body !== "object") return null;
  const row = body as Record<string, unknown>;
  const required = count(row.required);
  if (required === null) return null;
  const available = count(row.available) ?? 0;
  const deficit = count(row.deficit) ?? Math.max(0, required - available);
  return { required, available, deficit };
}

export function notifyCreditsChanged(detail?: CreditsChangedDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<CreditsChangedDetail>(CREDITS_CHANGED_EVENT, { detail: detail ?? {} }));
}

export function notifyInsufficientCredits(detail: InsufficientCreditsDetail = {}): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<InsufficientCreditsDetail>(INSUFFICIENT_CREDITS_EVENT, { detail }));
}

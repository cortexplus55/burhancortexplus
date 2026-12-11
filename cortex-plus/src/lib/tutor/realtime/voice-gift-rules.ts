/*
  "İlk 2 dakika hediye"nin saf kuralları ve metinleri (11 Aralık 2026, T-3). Sunucu ve istemci aynı sabitleri okur;
  veritabanı ve ağ yok.
*/

/** Hediyenin süresi (saniye): doğrulanmış hesap başına bir kez. */
export const VOICE_GIFT_SECONDS = 120;
/** Hediyenin kapsadığı dakika sayısı (faturalamanın birimi 60 sn). */
export const VOICE_GIFT_MINUTES = 2;
/** Özellik anahtarı: kapalıyken yeni hediye verilmez. */
export const VOICE_GIFT_FLAG = "voice_gift";
/** Günlük küresel tavanın varsayılanı (Türkiye günü). */
export const VOICE_GIFT_DEFAULT_CAP = 200;
export const VOICE_GIFT_CAP_MIN = 1;
export const VOICE_GIFT_CAP_MAX = 5000;

/**
 * Hakkın durumu. SQL'in cevapları ("eligible", "used", "alias_used", "unverified", "cap", "claimed") ve kodun kapıları:
 * "off" (anahtar kapalı ya da göç yok), "protected" (harcama sigortası ya da koruma modu), "unknown" (okunamadı).
 */
export type VoiceGiftStatus =
  | "eligible"
  | "claimed"
  | "used"
  | "alias_used"
  | "unverified"
  | "cap"
  | "off"
  | "protected"
  | "unknown";

/** Anahtarın `metadata.daily_cap`'i: 1–5000 arası tam sayı; değilse varsayılan. */
export function resolveVoiceGiftCap(metadata: unknown): number {
  const raw = metadata && typeof metadata === "object" ? (metadata as { daily_cap?: unknown }).daily_cap : undefined;
  const value = typeof raw === "string" && raw.trim() ? Number(raw) : raw;
  if (typeof value !== "number" || !Number.isInteger(value)) return VOICE_GIFT_DEFAULT_CAP;
  if (value < VOICE_GIFT_CAP_MIN || value > VOICE_GIFT_CAP_MAX) return VOICE_GIFT_DEFAULT_CAP;
  return value;
}

/** Hediyenin rozeti (mikrofon düğmesinin yanında, hakkı duran öğrencide). */
export const VOICE_GIFT_BADGE = "İlk 2 dakika hediye";
/** Görüşmenin üst satırında kalan hediye süresi: "HEDİYE · 1:12". */
export function voiceGiftClock(remainingSeconds: number): string {
  const left = Math.max(0, Math.ceil(remainingSeconds));
  const minutes = Math.floor(left / 60);
  const seconds = left % 60;
  return `HEDİYE · ${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Hediye süresinin son 15 saniyesi: tek satırlık uyarı. */
export const VOICE_GIFT_ENDING_NOTICE = "Hediye süren bitmek üzere; görüşme birazdan kapanacak.";
/** Günlük tavan doldu: kredili yol açık. */
export const VOICE_GIFT_CAP_MESSAGE = "Bugün hediye görüşmeler doldu, yarın yine dene. Kredinle hemen konuşabilirsin.";

/** Hediye bittikten sonraki pencerenin metinleri. */
export const VOICE_GIFT_END_COPY = {
  title: "Hediye süren bitti",
  body: "Konuştuklarınız sohbete kaydedildi.",
  /** Kredi yetiyorsa: öğrenci onaylamadan kesinti başlamaz. */
  continueLabel: (minuteCredits: number) => `Devam et · dakikası ${minuteCredits} Kredi`,
  closeLabel: "Sohbete dön",
} as const;

/** Hediye süresi bitti mi (bağlantıdan bu yana, sunucu ya da istemci saati). */
export function voiceGiftOver(elapsedSeconds: number): boolean {
  return elapsedSeconds >= VOICE_GIFT_SECONDS;
}

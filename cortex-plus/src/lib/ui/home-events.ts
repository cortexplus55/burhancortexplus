/** Ana ekranın üst çubuğundaki "Başla" düğmesi sohbet paneline bu olayla haber verir (13 Kasım 2026). */
export const HOME_START_EVENT = "cp:home-start";

/**
 * Öğretmen v3 sohbet şeridindeki saat düğmesi geçmiş paneline bu olayla haber verir (21 Kasım 2026). Olay iptal
 * edilebilir: panel dinliyorsa `preventDefault()` der; dinleyen yoksa düğme Geçmiş konuşmalar sayfasını açar.
 * `detail.opener`: çekmece kapanınca odağın döneceği düğme.
 */
export const TUTOR_HISTORY_EVENT = "cp:tutor-history";
export type TutorHistoryDetail = { opener?: HTMLElement | null };

/**
 * "+" eylem sayfasının "Öğretmenine gönder" satırları (10 Aralık 2026, PR-4B): öğretmen sohbeti açıksa bu olayla
 * kamera, galeri, dosya penceresi ya da yazma alanı aynı dokunuşta açılır (dosya seçici kullanıcı dokunuşu ister).
 * Olay iptal edilebilir: sohbet dinliyorsa `preventDefault()` der; dinleyen yoksa satır `/ogretmen?gonder=` adresine
 * gider ve oraya varınca dosya penceresi açılır. `detail.arrived`: sayfaya yeni varıldı (dokunuş yok; seçici açılamaz).
 */
export const HOME_SEND_EVENT = "cp:home-send";
export const HOME_SEND_KINDS = ["kamera", "foto", "dosya", "yaz"] as const;
export type HomeSendKind = (typeof HOME_SEND_KINDS)[number];
export type HomeSendDetail = { kind: HomeSendKind; arrived?: boolean };

export function isHomeSendKind(value: unknown): value is HomeSendKind {
  return typeof value === "string" && (HOME_SEND_KINDS as readonly string[]).includes(value);
}

/**
 * Mobil ana ekranın soru çubuğundaki mikrofon (10 Aralık 2026, T-1): öğretmen sohbeti dinliyorsa `preventDefault()`
 * der ve sesli görüşmeyi aynı dokunuşta açar (iOS sesi ancak dokunuşla başlatır); dinleyen yoksa yazılı sohbet açılır.
 */
export const HOME_VOICE_EVENT = "cp:home-voice";

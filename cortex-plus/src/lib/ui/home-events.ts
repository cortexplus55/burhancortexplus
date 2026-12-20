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

/** Öğretmen bu ekrandaysa yerinde açılır. Dinleyici yoksa çağıran normal bağlantıyı izler. */
export function openTeacherInput(kind: HomeSendKind): boolean {
  const event = new CustomEvent<HomeSendDetail>(HOME_SEND_EVENT, { cancelable: true, detail: { kind } });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

export function isHomeSendKind(value: unknown): value is HomeSendKind {
  return typeof value === "string" && (HOME_SEND_KINDS as readonly string[]).includes(value);
}

/**
 * Soru çubuğundaki mikrofon (10 Aralık 2026, T-1): öğretmen sohbeti dinliyorsa `preventDefault()` der ve sesli
 * görüşmeyi aynı dokunuşta açar (iOS sesi ancak dokunuşla başlatır). Dinleyen yoksa (Sınavlar, hazırlık, Stüdyo,
 * Kütüphane; 11 Aralık 2026) öğretmen ekranı `HOME_VOICE_HREF` ile açılır ve varınca sesli görüşme başlar.
 */
export const HOME_VOICE_EVENT = "cp:home-voice";

/**
 * Başka sekmedeki mikrofonun adresi: öğretmen ekranına varınca kabuk adresi temizler ve `HOME_VOICE_EVENT` gönderir;
 * sesli görüşme orada da dinlenmiyorsa yazılı sohbet açılır. Ses motoru dokunuş anında, sayfa değişmeden önce uyandırılır
 * (`primeVoiceEngine`); istemci içi geçiş aynı belgede kaldığı için uyanık kalır.
 */
export const HOME_VOICE_PARAM = "konus";
export const HOME_VOICE_HREF = `/ogretmen?${HOME_VOICE_PARAM}=1`;

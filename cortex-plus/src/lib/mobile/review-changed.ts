/** Yalnız başarılı kayıttan sonra. Hızlı kart geçişlerini dinleyici tek eşitlemede toplar. */
export const DECK_CHANGED = "cx:general-review-changed";

export function notifyReviewChanged() {
  window.dispatchEvent(new Event(DECK_CHANGED));
}

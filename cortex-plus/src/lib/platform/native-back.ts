/**
 * Android geri tuşu (4 Aralık 2026). Saf; açılış katmanı (`native-bootstrap.tsx`) uygular.
 *
 * - Uygulama içinde geçmiş varsa bir sayfa geri.
 * - Ana sekmenin kökündeyken (geçmiş yok) ilk basış "Çıkmak için tekrar bas" der; 2 sn içindeki ikinci basış
 *   uygulamayı kapatır. Kazara tek basışla uygulamadan çıkılmaz.
 */

export const BACK_EXIT_WINDOW_MS = 2000;
export const BACK_EXIT_HINT = "Çıkmak için tekrar bas";

export type BackAction = { kind: "back" } | { kind: "hint" } | { kind: "exit" };

export function decideBack(canGoBack: boolean, lastHintAt: number | null, now: number): BackAction {
  if (canGoBack) return { kind: "back" };
  if (lastHintAt !== null && now - lastHintAt <= BACK_EXIT_WINDOW_MS) return { kind: "exit" };
  return { kind: "hint" };
}

/**
 * Android geri tuşunu açık bir katmanın (ilk açılış akışı) önce görmesi için tek kayıt (6 Aralık 2026).
 * `native-bootstrap.tsx` geri tuşunda önce bunu sorar; `true` dönerse tuş işlenmiş sayılır.
 */

let handler: (() => boolean) | null = null;
let overlay: (() => boolean) | null = null;

/** Açık ekranın geri davranışını değiştirmeden, üstteki geçici paneli önce kapat. */
export function interceptNativeOverlay(next: () => boolean): () => void {
  overlay = next;
  return () => { if (overlay === next) overlay = null; };
}

export function setNativeBackHandler(next: (() => boolean) | null): void {
  handler = next;
}

export function runNativeBackHandler(): boolean {
  try {
    if (overlay?.()) return true;
    return handler?.() ?? false;
  } catch {
    return false;
  }
}

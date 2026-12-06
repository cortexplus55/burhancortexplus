/**
 * Android geri tuşunu açık bir katmanın (ilk açılış akışı) önce görmesi için tek kayıt (6 Aralık 2026).
 * `native-bootstrap.tsx` geri tuşunda önce bunu sorar; `true` dönerse tuş işlenmiş sayılır.
 */

let handler: (() => boolean) | null = null;

export function setNativeBackHandler(next: (() => boolean) | null): void {
  handler = next;
}

export function runNativeBackHandler(): boolean {
  if (!handler) return false;
  try {
    return handler();
  } catch {
    return false;
  }
}

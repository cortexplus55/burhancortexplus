import { AlertCircle } from "lucide-react";

/**
 * Alanın altındaki hata satırı (P3, 12 Aralık 2026): kırmızı, ikonlu, ekran okuyucuya hemen okunur. Giriş ve kayıt
 * ekranlarında hatalar sayfanın üstünde ya da bildirim balonunda değil, ilgili alanın altında söylenir.
 */
export function FieldError({ id, message }: { id: string; message?: string | null }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="cx-field-error">
      <AlertCircle size={16} aria-hidden />
      <span>{message}</span>
    </p>
  );
}

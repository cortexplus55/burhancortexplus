/**
 * Telefon tarayıcı kimliği mi (saf)? iPhone, iPod ve "Mobile" taşıyan Android; tablet (iPad, "Mobile"sız Android) ve
 * masaüstü değil. P4 (12 Aralık 2026): telefon tarayıcısında mobil ana ekran (`ui.v2.mobilWeb`).
 */
export function isPhoneUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false;
  if (/iPhone|iPod/i.test(userAgent)) return true;
  return /Android/i.test(userAgent) && /Mobile/i.test(userAgent);
}

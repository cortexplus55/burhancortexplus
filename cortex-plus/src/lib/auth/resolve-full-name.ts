import { isAppleRelayEmail } from "@/lib/auth/apple-relay";

/**
 * Kayıtta kullanılacak ad.
 *
 * Sihirbazdaki "Google ile devam et" ad alanı doldurulmadan basılabiliyor;
 * o zaman ad Google hesabından (full_name / name) alınır, o da yoksa
 * e-postanın @ öncesi. Öğrenci adını sonra profilden değiştirebilir.
 *
 * Apple (10 Aralık 2026): Apple adı yalnız ilk yetkilendirmede ve yalnız yerel yanıtta verir; web akışında hiç gelmez.
 * Apple ile açılan hesapta e-postanın harfleri ad yapılmaz (gizli aktarım adresinde rastgele harfler): ad yoksa boş
 * döner, selam "Merhaba" olur.
 */
export function resolveFullName(
  typed: string | null | undefined,
  user: {
    email?: string | null;
    user_metadata?: Record<string, unknown> | null;
    app_metadata?: Record<string, unknown> | null;
  },
): string {
  const fromForm = (typed ?? "").trim();
  if (fromForm.length >= 2) return fromForm.slice(0, 120);
  const meta = user.user_metadata ?? {};
  for (const key of ["full_name", "name"]) {
    const value = meta[key];
    if (typeof value === "string" && value.trim().length >= 2) return value.trim().slice(0, 120);
  }
  if (nameless(user)) return "";
  return (user.email?.split("@")[0]?.trim() ?? "").slice(0, 120);
}

/** Adı olmasa da hesap açılır mı (Apple ile açılmış hesap). */
export function nameless(user: { email?: string | null; app_metadata?: Record<string, unknown> | null }): boolean {
  return isAppleRelayEmail(user.email) || user.app_metadata?.provider === "apple";
}

/**
 * Apple'ın "E-postamı Gizle" adresi (10 Aralık 2026). Apple ile giren öğrenci gerçek adresini gizleyebilir; hesap
 * `xxxx@privaterelay.appleid.com` gibi bir aktarım adresiyle açılır ve Apple gelen e-postayı öğrencinin kutusuna iletir
 * (yalnız gönderen alan adımız Apple'a kayıtlıysa; `docs/delivery/GIRIS-SAGLAYICILARI.md`).
 *
 * - Bu adres tek kullanımlık (geçici) adres SAYILMAZ: kayıt kapısı onu reddetmez (`email-policy.ts`).
 * - Ekranda ham gösterilmez: öğrenci rastgele harflerden oluşan bir adres görüp şaşırmasın.
 * - Adresin harfleri ad sayılmaz (selam "Merhaba" olur; e-posta zaten ad sayılmıyor).
 */

export const APPLE_RELAY_DOMAIN = "privaterelay.appleid.com";
export const APPLE_RELAY_LABEL = "Apple ile gizlenen e-posta";

export function isAppleRelayEmail(email: string | null | undefined): boolean {
  const domain = (email ?? "").trim().toLowerCase().split("@")[1] ?? "";
  return domain === APPLE_RELAY_DOMAIN || domain.endsWith(`.${APPLE_RELAY_DOMAIN}`);
}

/** Öğrenciye gösterilecek adres: aktarım adresi yerine açıklaması. */
export function displayEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  return isAppleRelayEmail(email) ? APPLE_RELAY_LABEL : email;
}

/** Yarı gizli adres ("a•••@gmail.com"); aktarım adresinde açıklaması. */
export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  if (isAppleRelayEmail(email)) return APPLE_RELAY_LABEL;
  const [local, domain] = email.trim().split("@");
  if (!local || !domain) return null;
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}•••@${domain}`;
}

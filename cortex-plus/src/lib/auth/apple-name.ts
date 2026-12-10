/**
 * Apple'ın verdiği ad (10 Aralık 2026, G-2). Apple adı yalnız ilk yetkilendirmede ve yalnız uygulamanın yerel
 * yanıtında verir (Supabase belgesi: kimlik belirtecinde ad yok; `updateUser` ile yazılır). Ad bir kez yazılır:
 * hesapta ad varsa (öğrenci ya da önceki giriş yazmış) dokunulmaz.
 */

export const APPLE_NAME_PART_MAX = 60;

/** Kontrol karakteri ve fazla boşluk yok, en çok 60 karakter. */
export function cleanAppleNamePart(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, APPLE_NAME_PART_MAX);
}

export type AppleName = { fullName: string; givenName: string; familyName: string };

/** Ad ve soyaddan tam ad; ikisi birlikte 2 harften kısaysa `null`. */
export function appleName(given: unknown, family: unknown): AppleName | null {
  const givenName = cleanAppleNamePart(given);
  const familyName = cleanAppleNamePart(family);
  const fullName = [givenName, familyName].filter(Boolean).join(" ");
  return fullName.length >= 2 ? { fullName, givenName, familyName } : null;
}

/** Hesapta zaten ad var mı (kayıt sihirbazının ve Google'ın yazdığı alanlar). */
export function hasAccountName(metadata: Record<string, unknown> | null | undefined): boolean {
  const meta = metadata ?? {};
  return ["full_name", "name"].some((key) => {
    const value = meta[key];
    return typeof value === "string" && value.trim().length >= 2;
  });
}

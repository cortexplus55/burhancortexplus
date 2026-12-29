import type { TeacherCharacterId } from "./characters";

// Sadece açık ders başlığından, cihazda. Öneri tercihleri ve oturum sesini değiştirmez.
export function lessonRecommendation(title?: string | null): { teacher: TeacherCharacterId; reason: string } | null {
  if (!title) return null;
  const words = new Set(title.slice(0, 180).normalize("NFC").toLocaleLowerCase("tr-TR").split(/[^\p{L}]+/u));
  const has = (...terms: string[]) => terms.some(term => words.has(term));
  const calculation = has("matematik", "geometri", "denklem", "denklemler", "orantı", "türev", "integral", "kesirler", "cebir");
  const comparison = has("tarih", "coğrafya", "edebiyat", "karşılaştırma", "benzetme");
  const foundations = has("başlangıç", "temeller", "temelleri", "giriş");
  if (foundations) return { teacher:"bilge", reason:"temelden başlayıp her adımı ayrı ayrı açıklayabilir." };
  if (calculation === comparison) return null;
  return calculation
    ? { teacher:"aras", reason:"kısa adımlarla açıklayabilir." }
    : { teacher:"duru", reason:"benzetmelerle anlatabilir." };
}

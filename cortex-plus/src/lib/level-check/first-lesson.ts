import type { MapUnitInput } from "@/lib/mastery-map/plan";
import { poolIdFromSetupId } from "@/lib/level-check/select";

/** Kurulumda öz değerlendirme yapan veya çalışma kanıtı olan öğrenciye tekrar sormayız. */
export function firstLessonUnits(
  completedLessons: number,
  preferences: unknown,
  map: MapUnitInput[] | null,
): string[] {
  if (completedLessons !== 1 || !map?.length) return [];
  const units = (preferences as {officialPlan?: { units?: { unitId: string; rating?: unknown }[] }} | null)?.officialPlan?.units;
  if (!Array.isArray(units) || units.some(u => u?.rating)) return [];
  if (map.some(u => u.selfRating || u.outcomes.some(o => o.state.n > 0))) return [];
  const available = new Set(map.map(u => u.unitId));
  return [...new Set(units.flatMap(u => {
    const pool = typeof u?.unitId === "string" && poolIdFromSetupId(u.unitId);
    return pool && available.has(pool) ? [u.unitId] : [];
  }))].slice(0, 400);
}

/** Sadece açıkça etiketlenmiş sonuçlar. Kimlik, puan ve sıralama nete veya yüzdeye çevrilmez. */
export function reportResult(text: string): string | null {
  const found = new Set<string>();
  const fields = text.slice(0, 150_000).normalize("NFKC")
    .toLocaleLowerCase("tr-TR")
    .replace(/[−–]/g, "-")
    .replace(/(\d)\s*([.,])\s*(?=\d)/g, "$1$2")
    .replace(/\s+/g, " ").matchAll(
    /(?:^|\s)(toplam net|net sayısı|başarı yüzdesi|başarı oranı)\s*[:=]?\s*(%?)\s*(-?\d{1,3}(?:[,.]\d{1,3})?)(?![\d,.\p{L}])(?:\s*(%))?/gu,
  );
  for (const [, field, before, raw, after] of fields) {
    const value = Number(raw?.replace(",", "."));
    if (!Number.isFinite(value)) continue;
    if (field?.startsWith("başarı")) {
      if (value >= 0 && value <= 100 && (before || after || field === "başarı yüzdesi")) found.add(`%${value.toLocaleString("tr-TR")} başarı`);
    } else if (!before && !after && value >= -100 && value <= 400) found.add(`${value.toLocaleString("tr-TR")} net`);
  }
  return found.size === 1 ? [...found][0]! : null;
}

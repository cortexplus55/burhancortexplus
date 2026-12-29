import { PRIORITY_V1 } from "@/lib/adaptive/config/mastery-v1";
import type { UnitRating } from "@/lib/curriculum/official-setup-select";

export type OrderableUnit = { topic: string; programId: string; part: string | null; rating?: UnitRating | null };

export type OfficialUnitPriority = {
  /** Pay ve risk 0–1 aralığında. Bilinmeyen değer öncelik kazandırmaz. */
  examWeight: number | null;
  forgettingRisk: number | null;
  practiceLoss?: number;
};

function score(input?: OfficialUnitPriority) {
  if (input?.practiceLoss != null) return input.practiceLoss;
  const ratio = (v?: number | null) => v != null && Number.isFinite(v) ? Math.max(0, Math.min(v, 1)) : 0;
  return PRIORITY_V1.importanceWeight * ratio(input?.examWeight) +
    PRIORITY_V1.reviewUrgencyWeight * ratio(input?.forgettingRisk);
}

/**
 * Aynı resmî program ve bölüm bir ön koşul zinciridir. Sıradaki zayıf ünite
 * kendi ön koşullarını da öne alır. Eşitlikte eski dönüşümlü sıra korunur.
 * Öz değerlendirme bir üniteyi kısaltabilir, fakat hiçbirini plandan silmez.
 * Doğrulanmış tekrarın atlanmasına learned-skip sunucuda karar verir.
 */
export function orderOfficialUnits<U extends OrderableUnit>(
  units: readonly U[],
  options: { manualOrder?: boolean; priorities?: ReadonlyMap<U, OfficialUnitPriority> } = {},
): U[] {
  if (options.manualOrder || !units.some((u) => u.rating === "zayif" || u.rating === "iyi")) return units.slice();
  const groups = new Map<string, U[]>();
  for (const unit of units) {
    const key = `${unit.part ?? ""}|${unit.programId}`;
    const list = groups.get(key) ?? [];
    list.push(unit);
    groups.set(key, list);
  }
  const chains: { unit: U; priority: number }[][] = [];
  for (const list of groups.values()) {
    const chain: { unit: U; priority: number }[] = [];
    let priority: number | null = null;
    for (let index = list.length - 1; index >= 0; index--) {
      const unit = list[index]!;
      if (unit.rating === "zayif") priority = score(options.priorities?.get(unit));
      if (priority != null && unit.rating !== "iyi") chain.push({ unit, priority });
    }
    if (chain.length) chains.push(chain.reverse());
  }
  const front: U[] = [];
  while (chains.length) {
    const best = Math.max(...chains.map(chain => chain[0]!.priority));
    // Tek seferde her eşit zincirin yalnızca başı açılabilir.
    for (const chain of chains) if (chain[0]!.priority === best) front.push(chain.shift()!.unit);
    for (let i = chains.length - 1; i >= 0; i--) if (!chains[i]!.length) chains.splice(i, 1);
  }
  const placed = new Set(front);
  const middle = units.filter((u) => !placed.has(u) && u.rating !== "iyi");
  const known = units.filter((u) => !placed.has(u) && u.rating === "iyi");
  return [...front, ...middle, ...known];
}

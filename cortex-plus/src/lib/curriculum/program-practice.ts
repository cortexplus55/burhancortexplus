import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { poolUnit } from "@/lib/content-pool/keys";
import { poolIdFromSetupId } from "@/lib/level-check/select";
import { wrongRule } from "@/lib/mastery-map/net";
import { readProgramGoal } from "@/lib/learning/target-plan";
import { programTestWeight } from "./yks-alan";

export type PracticeGoal = {
  topic: string; answered: number; net: number; wrong: number; priority: number;
  focus: "lastWeek" | "reference" | "practice";
};

/** Yalnız bu hazırlığın işaretlenmiş, hâlâ geçerli alıştırmaları.
 * Aynı sorunun son cevabı sayılır. Sonuç bir deneme ya da yerleşme neti değildir. */
export async function programPractice(service: SupabaseClient, input: {
  userId: string; prepId: string; preferences: unknown; daysToExam?: number; now?: Date;
}): Promise<PracticeGoal[]> {
  const { preferences, daysToExam: days, userId, prepId, now = new Date() } = input;
  if (process.env.NEXT_PUBLIC_YKS_PROGRAM_GOAL !== "1" || !days || days < 1 || !Number.isInteger(days)) return [];
  const goal = readProgramGoal(preferences);
  const units = (preferences as { officialPlan?: { units?: unknown } } | null)?.officialPlan?.units;
  if (!goal || !Array.isArray(units)) return [];
  const { data, error } = await service.from("item_responses")
    .select("unit_id, outcome_id, item_id, correct, chosen, created_at, item_bank!inner(status)")
    .eq("user_id", userId).eq("prep_id", prepId).eq("source", "practice")
    .eq("item_bank.status", "verified").not("chosen", "is", null)
    .lte("created_at", now.toISOString()).order("created_at", { ascending: false })
    .order("id", { ascending: false }).limit(500);
  if (error || !data?.length) return [];
  const seen = new Set<string>();
  const byUnit = new Map<string, typeof data>();
  for (const row of data) {
    if (!row.item_id || seen.has(row.item_id) || typeof row.correct !== "boolean" ||
        !Number.isInteger(row.chosen) || !(Date.parse(row.created_at) <= now.getTime())) continue;
    seen.add(row.item_id);
    const list = byUnit.get(row.unit_id) ?? [];
    list.push(row);
    byUnit.set(row.unit_id, list);
  }
  // Planlama tercihi: son hafta veya öğrencinin hedefi son taban sıranın
  // gerisindeyse test ağırlığını da gözet. Sıradan puan, süre veya net çıkarma.
  const focus = days <= 7 ? "lastWeek" : goal.targetRank > goal.rank ? "reference" : "practice";
  const results: PracticeGoal[] = [];
  for (const u of units) {
    if (!u || typeof u.topic !== "string" || typeof u.unitId !== "string" || !Array.isArray(u.codes)) continue;
    const id = poolIdFromSetupId(u.unitId);
    if (!id || !byUnit.has(id)) continue;
    const unit = poolUnit(id);
    if (!unit || unit.program.kind !== "yks" || unit.program.id !== u.programId) continue;
    const codes = new Set(unit.outcomes.filter(o => u.codes.includes(o.code)).map(o => o.outcomeId));
    const sample = byUnit.get(id)!.filter(r => codes.has(r.outcome_id)).slice(0, 20);
    const weight = programTestWeight(goal.area, u.programId, u.part);
    if (sample.length < 3 || !weight) continue;
    const wrong = sample.filter(r => !r.correct).length;
    const net = sample.length - wrong - wrong / wrongRule("YKS");
    const loss = (sample.length - net) / sample.length;
    results.push({ topic: u.topic, answered: sample.length, net, wrong, focus,
      priority: loss * (focus === "practice" ? 1 : weight) });
  }
  return results;
}

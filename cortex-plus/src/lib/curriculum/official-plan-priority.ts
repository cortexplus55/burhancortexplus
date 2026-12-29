import "server-only";
import { programPractice } from "./program-practice";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ADAPTIVE_LEARNING_FLAG, isFeatureEnabled } from "@/lib/admin/feature-flags";
import { poolUnit } from "@/lib/content-pool/keys";
import { officialSubjectShare } from "@/lib/curriculum/official-setup";
import { orderOfficialUnits, type OfficialUnitPriority, type OrderableUnit } from "@/lib/curriculum/official-plan-order";
import { readProgramGoal } from "@/lib/learning/target-plan";
import { isSetupExam, programTestWeight, type SetupExam } from "@/lib/curriculum/yks-alan";
import { evidenceDecay } from "@/lib/learning/mastery-policy";
import type { ScheduleTopicInput } from "@/lib/learning/exam-schedule-v2";
import { poolIdFromSetupId } from "@/lib/level-check/select";

type Planned = OrderableUnit & { unitId: string; codes: string[] };
type OfficialPlan<U extends Planned> = { exam: SetupExam; units: U[] };

/** Yalnız bu öğrencinin, bu ünitede seçilmiş kazanımları. Sınav
 * sonucuna, atlama hakkına ve öğrenci kaydına veri taşınmaz. */
async function readPriorities<U extends Planned>(
  service: SupabaseClient, userId: string, plan: OfficialPlan<U>, now: Date, preferences?: unknown,
) {
  // Hedef sırası, öğrenci düzeyinin veya netin yerine kullanılmaz.
  const goal = plan.exam === "yks" && process.env.NEXT_PUBLIC_YKS_PROGRAM_GOAL === "1"
    ? readProgramGoal(preferences) : null;
  const priorities = new Map<U, OfficialUnitPriority>();
  const targets = new Map<string, U[]>();
  for (const unit of plan.units) {
    if (unit.rating !== "zayif") continue;
    const poolId = poolIdFromSetupId(unit.unitId);
    const pool = poolId && poolUnit(poolId);
    if (!pool || pool.program.id !== unit.programId || pool.program.kind !== plan.exam) continue;
    const codes = new Set(unit.codes);
    const included = pool.outcomes.filter(o => codes.has(o.code));
    if (!included.length) continue;
    priorities.set(unit, {
      examWeight: goal
        ? programTestWeight(goal.area, unit.programId, unit.part)
        : officialSubjectShare(plan.exam, unit.programId, unit.part),
      forgettingRisk: null,
    });
    for (const outcome of included) {
      const owners = targets.get(outcome.outcomeId) ?? [];
      owners.push(unit);
      targets.set(outcome.outcomeId, owners);
    }
  }

  const ids = [...targets.keys()];
  const ages = new Map<U, { sum: number; count: number }>();
  // Kullanıcı ve kazanım başına tek satır. İstek boyu küçük kalır. Eksik
  // sayfa varsa kısmi geçmişe dayalı karşılaştırma yapılmaz.
  for (let start = 0; start < ids.length; start += 64) {
    const { data, error } = await service.from("outcome_mastery")
      .select("outcome_id, n, updated_at")
      .eq("user_id", userId).in("outcome_id", ids.slice(start, start + 64));
    if (error || !data) return priorities;
    for (const row of data) {
      const last = Date.parse(row.updated_at);
      if (!(Number(row.n) > 0) || !Number.isFinite(last) || last > now.getTime()) continue;
      const risk = 1 - evidenceDecay((now.getTime() - last) / 86_400_000);
      for (const unit of targets.get(row.outcome_id) ?? []) {
        const age = ages.get(unit) ?? { sum: 0, count: 0 };
        age.sum += risk;
        age.count++;
        ages.set(unit, age);
      }
    }
  }
  for (const [unit, risk] of ages) priorities.get(unit)!.forgettingRisk = risk.sum / risk.count;
  return priorities;
}

function competingChains(units: Planned[]) {
  return new Set(units.filter(u => u.rating === "zayif").map(u => `${u.part ?? ""}|${u.programId}`)).size > 1;
}

/** Kurulumdan önce konu ve kazanımlar verifyPlannedUnits ile doğrulanır. */
export async function planOfficialUnits<U extends Planned>(
  service: SupabaseClient, userId: string, plan: OfficialPlan<U>,
  options: { manualOrder: boolean; now?: Date; preferences?: unknown },
): Promise<U[]> {
  if (options.manualOrder) return plan.units.slice();
  if (!competingChains(plan.units) || !await isFeatureEnabled(service, ADAPTIVE_LEARNING_FLAG, userId)) {
    return orderOfficialUnits(plan.units);
  }
  const priorities = await readPriorities(service, userId, plan, options.now ?? new Date(), options.preferences).catch(() => undefined);
  return orderOfficialUnits(plan.units, { priorities });
}

/** Takvimi yenilerken yalnız otomatik ve resmî yol. Öğrencinin sırası,
 * başka kaynaktan eklenen konular ve başlatılan adımlar korunur. */
export async function refreshOfficialOrder(
  service: SupabaseClient, input: { userId: string; prepId: string; topics: ScheduleTopicInput[]; now?: Date; daysToExam?: number },
): Promise<ScheduleTopicInput[]> {
  const { topics, userId, prepId } = input;
  if (topics.length < 2 || topics.some(t => t.sourceRefs?.length || t.prerequisites?.length)) return topics;
  if (!await isFeatureEnabled(service, ADAPTIVE_LEARNING_FLAG, userId)) return topics;
  const { data, error } = await service.from("exam_preps")
    .select("learning_preferences, topic_order_manual")
    .eq("user_id", userId).eq("id", prepId).maybeSingle();
  const plan = data?.learning_preferences?.officialPlan as OfficialPlan<Planned> | undefined;
  if (error || data?.topic_order_manual !== false || !plan || !isSetupExam(plan.exam) ||
      !Array.isArray(plan.units) || plan.units.length !== topics.length) return topics;

  // Eşleştirme birebir olmalı. Yeni bir sıranın eski etkinlik türlerini
  // değiştirmemesi için ilk kurulumdaki pathIndex korunur.
  const byTopic = new Map(plan.units.map(u => [u.topic, u]));
  if (byTopic.size !== topics.length || new Set(topics.map(t => t.title)).size !== topics.length) return topics;
  const units: (Planned & { schedule: ScheduleTopicInput })[] = [];
  for (const [index, topic] of topics.entries()) {
    const unit = byTopic.get(topic.title);
    if (!unit || !Array.isArray(unit.codes) || typeof unit.unitId !== "string") return topics;
    // Tanı yenilendiğinde eski öz değerlendirme önceliği sabitlemesin.
    // Ölçülmüş bir ön koşul, iyi biliniyor diye zincirin arkasına düşmez.
    const rating = topic.measuredLevel === "weak" ? "zayif" :
      topic.measuredLevel === "solid" || topic.measuredLevel === "emerging" ? null : unit.rating;
    units.push({ ...unit, rating, schedule: { ...topic, pathIndex: topic.pathIndex ?? index } });
  }
  if (!competingChains(units) && !units.some(u => u.schedule.measuredLevel === "weak")) return topics;
  const priorities = await readPriorities(service, userId, { exam: plan.exam, units }, input.now ?? new Date(), data.learning_preferences);
  const practice = await programPractice(service, { ...input, preferences: data.learning_preferences }).catch(() => []);
  const losses = new Map(practice.map(item => [item.topic, item.priority]));
  const weak = units.filter(u => u.rating === "zayif");
  // Eksik veri eski sırayı değiştirmez. Farklı ölçekleri birbiriyle kıyaslama.
  if (weak.length > 1 && weak.every(u => losses.has(u.topic) && priorities.has(u))) {
    for (const u of weak) priorities.get(u)!.practiceLoss = losses.get(u.topic);
  }
  return orderOfficialUnits(units, { priorities }).map(unit => unit.schedule);
}

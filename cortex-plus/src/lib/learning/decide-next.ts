/**
 * Hazırlık Motoru Aşama 7 (17 Aralık 2026): sıradaki adım kararı. Saf ve belirlenimci: aynı girdiye her zaman aynı
 * karar (sorgu yok, saat dışarıdan). Bayrak `prep_engine_decide`; gölge mod: karar kaydedilir, ekran bugünkü sırayı
 * gösterir. Aşama 6'nın ünite puanına dayanır (`topic-state.ts`).
 *
 * Kurallar (ilk uyan kazanır):
 *   (a) Sınava 3 gün ya da daha az kaldıysa: ücretli planda bitmemiş yazılı deneme; yoksa en düşük puanlı ünitenin
 *       kısa testi.
 *   (b) Sıradaki ders bir önkoşul üniteye dayanıyor ve o ünitede açık zayıf nokta varsa: o zayıflığa kısa alıştırma.
 *   (c) Tekrarı gelmiş kart varsa (SM-2): tekrar kartları.
 *   (d) Son testi biten ünitenin puanı 75'in altındaysa: aynı ünitenin hedefli alıştırması.
 *   (e) Aksi halde planda sıradaki adım.
 * Her karar öğrenciye gösterilecek tek cümle taşır (`reasonText`). Hata ya da boş girdide (e).
 */
import { READY_SCORE, type TopicStatus } from "@/lib/learning/topic-state";

export const PREP_ENGINE_DECIDE_FLAG = "prep_engine_decide";
export const EXAM_CLOSE_DAYS = 3;

export type DecisionRule = "exam_close" | "prerequisite_gap" | "reviews_due" | "low_unit" | "plan";
export type DecisionKind = string;

export type DecideNode = {
  id: string;
  kind: string;
  title: string;
  status: string;
  sortOrder: number;
  topicId: string | null;
};

export type DecideUnit = { id: string; label: string; sortOrder: number; prerequisiteIds: string[] };

export type DecideState = { score: number; status: TopicStatus; openWeakSpotCount: number; firstWeakSpot: string | null };

export type DecideInput = {
  today: string;
  examDate: string | null;
  paidPlan: boolean;
  nodes: readonly DecideNode[];
  units: readonly DecideUnit[];
  states: ReadonlyMap<string, DecideState>;
  reviewsDue: number;
  /** Son biten test türü adımın ünitesi (konu testi, ikinci test, odaklı pratik, doğru/yanlış, sözlü). */
  lastTestUnitId: string | null;
};

export type Decision = {
  rule: DecisionRule;
  /** Önerilen yol adımı; yolda karşılığı yoksa null (tür ve ünite yine kayıtlı). */
  nodeId: string | null;
  kind: DecisionKind;
  topicId: string | null;
  reasonText: string;
  /** Bugünkü sıralı yolun önerdiği adım (karşılaştırma için). */
  legacyNodeId: string | null;
};

const DONE = new Set(["done", "skipped"]);
const PRACTICE_KINDS = ["focused", "gaps", "quiz", "true_false"] as const;
const SHORT_TEST_KINDS = ["quiz", "focused", "final_check"] as const;
const DAY_MS = 86_400_000;

function daysUntil(today: string, examDate: string | null): number | null {
  if (!examDate) return null;
  const a = Date.parse(`${today.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${examDate.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / DAY_MS);
}

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, "")}…`;
}

function openNodes(nodes: readonly DecideNode[]): DecideNode[] {
  return [...nodes].filter((node) => !DONE.has(node.status)).sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
}

/** Bugünkü sıralı yolun adımı: bitmemiş ilk adım. */
export function legacyNextNode(nodes: readonly DecideNode[]): DecideNode | null {
  return openNodes(nodes)[0] ?? null;
}

function firstOpenOf(nodes: readonly DecideNode[], kinds: readonly string[], topicId: string | null): DecideNode | null {
  const open = openNodes(nodes);
  for (const kind of kinds) {
    const hit = open.find((node) => node.kind === kind && (topicId == null || node.topicId === topicId));
    if (hit) return hit;
  }
  return null;
}

function scoreOf(states: ReadonlyMap<string, DecideState>, unitId: string): number {
  return states.get(unitId)?.score ?? 0;
}

function planDecision(input: DecideInput, legacy: DecideNode | null): Decision {
  return {
    rule: "plan",
    nodeId: legacy?.id ?? null,
    kind: legacy?.kind ?? "plan",
    topicId: legacy?.topicId ?? null,
    reasonText: legacy ? `Planındaki sıradaki adım: «${clip(legacy.title, 70)}».` : "Planındaki adımların hepsi bitti.",
    legacyNodeId: legacy?.id ?? null,
  };
}

export function decideNext(input: DecideInput): Decision {
  let legacy: DecideNode | null = null;
  try {
    legacy = legacyNextNode(input.nodes);
    const unitLabel = (id: string) => clip(input.units.find((unit) => unit.id === id)?.label ?? "ünite", 60);

    // (a) Sınav çok yakın.
    const days = daysUntil(input.today, input.examDate);
    if (days != null && days >= 0 && days <= EXAM_CLOSE_DAYS) {
      const when = days === 0 ? "Sınavın bugün" : `Sınavına ${days} gün kaldı`;
      const written = input.paidPlan ? firstOpenOf(input.nodes, ["written_exam"], null) : null;
      if (written) {
        return {
          rule: "exam_close",
          nodeId: written.id,
          kind: "written_exam",
          topicId: null,
          reasonText: `${when}; tam bir yazılı denemeyle kendini ölçelim.`,
          legacyNodeId: legacy?.id ?? null,
        };
      }
      const weakest = [...input.units]
        .filter((unit) => input.states.get(unit.id)?.status !== "ready")
        .sort((a, b) => scoreOf(input.states, a.id) - scoreOf(input.states, b.id) || a.sortOrder - b.sortOrder)[0];
      if (weakest) {
        const test = firstOpenOf(input.nodes, SHORT_TEST_KINDS, weakest.id);
        return {
          rule: "exam_close",
          nodeId: test?.id ?? null,
          kind: test?.kind ?? "quiz",
          topicId: weakest.id,
          reasonText: `${when}; en zayıf ünite «${unitLabel(weakest.id)}» (%${scoreOf(input.states, weakest.id)}), kısa bir testle pekiştirelim.`,
          legacyNodeId: legacy?.id ?? null,
        };
      }
    }

    // (b) Sıradaki ders, açık zayıflığı olan bir önkoşula dayanıyor.
    const nextLesson = openNodes(input.nodes).find((node) => node.kind === "lesson") ?? null;
    if (nextLesson?.topicId) {
      const unit = input.units.find((u) => u.id === nextLesson.topicId);
      const gap = (unit?.prerequisiteIds ?? [])
        .map((id) => ({ id, state: input.states.get(id) }))
        .find((entry) => (entry.state?.openWeakSpotCount ?? 0) > 0);
      if (unit && gap) {
        const practice = firstOpenOf(input.nodes, PRACTICE_KINDS, gap.id);
        const spot = gap.state?.firstWeakSpot ? ` «${clip(gap.state.firstWeakSpot, 60)}»` : "";
        return {
          rule: "prerequisite_gap",
          nodeId: practice?.id ?? null,
          kind: practice?.kind ?? "focused",
          topicId: gap.id,
          reasonText: `«${unitLabel(unit.id)}» dersine geçmeden önce «${unitLabel(gap.id)}» ünitesindeki${spot} noktasını kısa bir alıştırmayla kapatalım.`,
          legacyNodeId: legacy?.id ?? null,
        };
      }
    }

    // (c) Tekrarı gelmiş kartlar.
    if (input.reviewsDue > 0) {
      return {
        rule: "reviews_due",
        nodeId: null,
        kind: "review",
        topicId: null,
        reasonText: `Bugün ${input.reviewsDue} tekrar seni bekliyor; aklında kalsın diye önce onları bitirelim.`,
        legacyNodeId: legacy?.id ?? null,
      };
    }

    // (d) Son testin ünitesi eşiğin altında.
    if (input.lastTestUnitId) {
      const state = input.states.get(input.lastTestUnitId);
      if (state && state.status !== "not_started" && state.score < READY_SCORE) {
        const practice = firstOpenOf(input.nodes, PRACTICE_KINDS, input.lastTestUnitId);
        return {
          rule: "low_unit",
          nodeId: practice?.id ?? null,
          kind: practice?.kind ?? "focused",
          topicId: input.lastTestUnitId,
          reasonText: `Son testte «${unitLabel(input.lastTestUnitId)}» ünitesi %${state.score}'de kaldı; aynı üniteden hedefli bir alıştırma yapalım.`,
          legacyNodeId: legacy?.id ?? null,
        };
      }
    }

    // (e) Plan.
    return planDecision(input, legacy);
  } catch {
    return planDecision(input, legacy);
  }
}

/** Gölge rapor: kuralların dağılımı ve bugünkü yolla uyuşma. */
export type DecisionShadowRow = { prepId: string; rule: DecisionRule; chosenNodeId: string | null; legacyNodeId: string | null };

export type DecisionShadowSummary = {
  rows: number;
  preps: number;
  byRule: Record<DecisionRule, number>;
  /** Önerilen adım bugünkü yolun adımıyla aynı. */
  agree: number;
  /** Yolda karşılığı olmayan öneri (tekrar oturumu ya da kurulacak alıştırma). */
  offPath: number;
};

export function summarizeDecisionShadow(rows: readonly DecisionShadowRow[]): DecisionShadowSummary {
  const byRule: Record<DecisionRule, number> = { exam_close: 0, prerequisite_gap: 0, reviews_due: 0, low_unit: 0, plan: 0 };
  let agree = 0;
  let offPath = 0;
  for (const row of rows) {
    byRule[row.rule] = (byRule[row.rule] ?? 0) + 1;
    if (row.chosenNodeId == null) offPath += 1;
    else if (row.chosenNodeId === row.legacyNodeId) agree += 1;
  }
  return { rows: rows.length, preps: new Set(rows.map((row) => row.prepId)).size, byRule, agree, offPath };
}

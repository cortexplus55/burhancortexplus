import { PLAN_PHASES, phaseForKind } from "@/lib/learning/exam-plan-phases";
import { isCheckpointMeta, isInterludeMeta, type PlanNodeKind } from "@/lib/learning/exam-prep-plan";
import { FINAL_SECTION_TITLE, inFinalSection } from "@/lib/learning/final-block";
import { countPathSteps } from "@/lib/learning/prep-metrics";
import { isExpressNodeMeta } from "@/lib/learning/express-mode";

/**
 * Konu bloğunun dışında tarihiyle duran adımların bölümü (30 Ekim 2026, Paket I): uzun planın 21-45-90
 * gün sonraki tekrarları, boş haftanın bakım tekrarı ve ara kontroller. Konu bölümüne konsalar yolun
 * ortasında tek adımlık "Konu 1" bölümleri çıkıyordu.
 */
export const REVIEW_SECTION_TITLE = "🔁 Aralıklı Tekrar ve Kontrol";
export const CHECKPOINT_SECTION_TITLE = "📝 Ara Deneme / Kontrol";
/**
 * K5 Ekspres mod (18 Aralık 2026, bayrak `express_mode`): ekspres düğümler (`session_meta.express`) konu bloğuna girmez,
 * kendi bölümünde durur. Yoksa başka ünitenin konusunu taşıyan ekspres ders etkin konunun bölümünü ikiye bölüyor, aynı
 * konu yolda iki kart oluyordu. İşaretsiz yolda bölümler bugünkü gibi.
 */
export const EXPRESS_SECTION_TITLE = "⚡ Ekspres mod";

/**
 * Çalışma yolunu konu (yoksa aşama) kartlarına böler (25 Ekim 2026).
 * Yalnız üzerinde çalışılan kart açık kalır; biten ve ilerideki kartlar
 * kapalıdır. Böylece bütün kilitli düğümler tek sayfada uzamaz.
 */
export type PathSectionNode = {
  id: string;
  kind: PlanNodeKind;
  sortOrder: number;
  status: string;
  sessionMeta?: {
    topicTitle?: string | null;
    topicId?: string | null;
    adaptive?: unknown;
    longReview?: unknown;
    checkpoint?: unknown;
    express?: unknown;
  } | null;
};

export type PathSection<T extends PathSectionNode> = {
  id: string;
  title: string;
  nodes: T[];
  done: number;
  total: number;
  active: boolean;
  locked: boolean;
  complete: boolean;
  /** Tarihe bağlı tekrar ve ara kontrol bölümü: tek konunun değil, o haftaların. */
  review?: boolean;
};

function topicKey(title: string): string {
  return title.trim().toLocaleLowerCase("tr-TR");
}

/** Düğümün bölüm anahtarı: ardışık aynı anahtar tek bölümdür; `final` sondaki tek bölümde toplanır. */
export type PathSectionKey = { key: string; title: string };

type SectionKeyNode = Pick<PathSectionNode, "sessionMeta"> & { kind: string };

/**
 * Sıralı düğümlerin bölüm anahtarları. `buildPathSections` ve ekspres düğümün ekleme yeri (`express-path.ts`) aynı
 * kuralı okur. `ordered` sıra numarasına göre dizili olmalı.
 */
export function pathSectionKeys(ordered: readonly SectionKeyNode[]): PathSectionKey[] {
  let introPlaced = false;
  // Son konu bloğundan sonraki hazırlık geneli adımlar tek son bölümde; devraldıkları 1. konunun adını taşımaz.
  // Yolun ortasındaki hazırlık geneli adım sırasını korur ve aşama adıyla görünür.
  let lastTopicIndex = -1;
  ordered.forEach((node, index) => {
    if (!inFinalSection(node.kind as PlanNodeKind, node.sessionMeta)) lastTopicIndex = index;
  });
  return ordered.map((node, index) => {
    const kind = node.kind as PlanNodeKind;
    const prepWide = inFinalSection(kind, node.sessionMeta);
    if (prepWide && index > lastTopicIndex) return { key: "final", title: FINAL_SECTION_TITLE };
    // K5: ekspres düğüm konu bloğuna girmez (yalnız işaretli düğümde; işaretsiz yolda anahtarlar bugünkü gibi).
    if (isExpressNodeMeta(node.sessionMeta)) return { key: "express", title: EXPRESS_SECTION_TITLE };
    if (isInterludeMeta(node.sessionMeta)) return { key: "interlude", title: REVIEW_SECTION_TITLE };
    const topic = prepWide ? undefined : node.sessionMeta?.topicTitle?.trim();
    if (topic) return { key: `topic:${topicKey(topic)}`, title: topic };
    let phaseId = phaseForKind(kind);
    if (kind === "lesson" && !introPlaced) {
      phaseId = "start";
      introPlaced = true;
    } else if (kind === "lesson") {
      introPlaced = true;
    }
    const phase = PLAN_PHASES.find((item) => item.id === phaseId);
    return { key: `phase:${phaseId}`, title: phase?.title ?? "Çalışma" };
  });
}

/**
 * `skipKinds`: ücretsiz hesapta açılamayan Plus türleri (`pathSkipKinds`). Bölümün "N adım" sayısı üst sayaçla aynı
 * işlevden (`countPathSteps`, 1 Aralık 2026): aksiyonsuz kilometre taşı ("Hazırsın") ve açılamayan Plus adımı
 * sayılmaz. Bölümün açık/biten/kilitli durumu yine bütün düğümlerden.
 */
export function buildPathSections<T extends PathSectionNode>(
  nodes: readonly T[],
  currentId: string | null,
  options: { skipKinds?: ReadonlySet<string> } = {},
): PathSection<T>[] {
  const ordered = [...nodes].sort((a, b) => a.sortOrder - b.sortOrder);
  const keys = pathSectionKeys(ordered);
  const groups: { key: string; id: string; title: string; nodes: T[]; review?: boolean }[] = [];
  const finalNodes: T[] = [];
  for (const [index, node] of ordered.entries()) {
    const { key, title } = keys[index]!;
    if (key === "final") {
      finalNodes.push(node);
      continue;
    }
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.nodes.push(node);
    else groups.push({ key, id: `${key}:${groups.length}`, title, nodes: [node], ...(key === "interlude" ? { review: true } : {}) });
  }
  for (const group of groups) {
    if (group.review && group.nodes.every((node) => isCheckpointMeta(node.sessionMeta))) {
      group.title = CHECKPOINT_SECTION_TITLE;
    }
  }
  if (finalNodes.length) {
    groups.push({ key: "final", id: `final:${groups.length}`, title: FINAL_SECTION_TITLE, nodes: finalNodes });
  }
  return groups.map((group) => {
    const { done, total } = countPathSteps(group.nodes, options.skipKinds);
    const size = group.nodes.length;
    return {
      id: group.id,
      title: group.title,
      nodes: group.nodes,
      done,
      total,
      active: group.nodes.some((node) => node.id === currentId),
      locked: size > 0 && group.nodes.every((node) => node.status === "locked"),
      complete: size > 0 && group.nodes.every((node) => node.status === "done"),
      ...(group.review ? { review: true } : {}),
    };
  });
}

export function sectionMasteryPct(
  nodes: readonly { id: string; status: string }[],
  scores: Record<string, number>,
): number | null {
  const values = nodes
    .filter((node) => node.status === "done")
    .map((node) => scores[node.id])
    .filter((value): value is number => typeof value === "number");
  if (!values.length) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

/** Kart başlığındaki "4 adım · Tamamlandı" satırı. */
export function sectionStatusLine(
  section: Pick<PathSection<PathSectionNode>, "done" | "total" | "locked" | "complete" | "active">,
  masteryPct: number | null,
): string {
  // Yalnız kilometre taşı olan bölümde ("Hazırsın") adım sayısı yazılmaz: "0 adım" demez.
  const count = section.total > 0 ? `${section.total} adım · ` : "";
  if (section.complete) {
    return masteryPct != null ? `${count}Tamamlandı · %${masteryPct}` : `${count}Tamamlandı`;
  }
  if (section.locked) return `${count}Kilitli`;
  const measured = section.done > 0 && masteryPct != null ? ` · %${masteryPct}` : "";
  if (section.active) return `${count}Devam ediyor${measured}`;
  if (section.done > 0) return `${count}${section.done}/${section.total} tamam${measured}`;
  return `${count}Sırada`;
}

/**
 * Bölüm listesindeki farklı konu sayısı (1 Kasım 2026). "Kalan konular (N konu)" eskiden bölüm sayıyordu:
 * tekrar araları ve aşama bölümleri de "konu" sayılınca 130 kazanımlı hazırlık 154 konu gösteriyordu.
 */
export function distinctTopicCount(sections: readonly { id: string; title: string }[]): number {
  return new Set(sections.filter((s) => s.id.startsWith("topic:")).map((s) => topicKey(s.title))).size;
}

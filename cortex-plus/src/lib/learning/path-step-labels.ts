import { isInterludeMeta, PLAN_NODE_META, type PlanNodeKind } from "@/lib/learning/exam-prep-plan";
import { inFinalSection } from "@/lib/learning/final-block";
import { expressStepLabel } from "@/lib/learning/express-mode";

/**
 * Yol adımının tür etiketi TEK yerden (1 Aralık 2026, çalışma yolu tutarlılığı). Canlıda dört konulu hazırlığın
 * aynı konu bloğunda iki adım da "Konu testi" yazıyordu: kayıtta ikinci test "İkinci test" diye adlandırılmıştı ama
 * yol, "Sıradaki" kartı ve Sınavlar kartı türün sabit adını (`PLAN_NODE_META`) basıyordu. Şimdi aynı konu altındaki
 * aynı tür adımlar sırasıyla ayırt edilir: ilk test kontrol ("Konu testi"), sonrakiler pekiştirme ("Pekiştirme
 * testi", "Pekiştirme testi 2"); öbür türlerde ikinci adım sıra numarası alır ("Doğru/Yanlış 2"); bölünmüş ünitenin
 * dersleri kendi parçasını ("Ders 2/3"). Yol, "Sıradaki" kartı, Sınavlar kartı ve adım sayfası aynı işlevi okur.
 *
 * Kural ders bağımsızdır: yalnız tür, sıra, kayıttaki test varyantı (`practiceVariant`) ve ders parçası okunur.
 * Konu bloğunun dışındaki adımlar (sınav finali, tarihli tekrar ve ara kontrol) türün adını taşır.
 */

/** İlk konu testinden sonraki testlerin adı: aynı konunun başka diliminden, uygulama düzeyinde sorar. */
export const FOLLOW_UP_QUIZ_LABEL = "Pekiştirme testi";

export type StepLabelNode = {
  id?: string | null;
  kind: string;
  title?: string | null;
  sortOrder?: number | null;
  sessionMeta?: {
    topicId?: string | null;
    topicTitle?: string | null;
    practiceVariant?: unknown;
    lessonPart?: unknown;
    lessonParts?: unknown;
    adaptive?: unknown;
    longReview?: unknown;
    checkpoint?: unknown;
    express?: unknown;
  } | null;
};

function baseTitle(kind: string): string {
  return PLAN_NODE_META[kind as PlanNodeKind]?.title ?? kind;
}

/** Kayıttaki test sırası: 0 ilk test, 1 ikinci, 2 üçüncü. Eski düğümde başlıktan; bilinmiyorsa null. */
function storedQuizVariant(node: StepLabelNode): number | null {
  const raw = node.sessionMeta?.practiceVariant;
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.max(0, Math.floor(raw));
  const title = (node.title ?? "").toLocaleLowerCase("tr");
  if (title.includes("üçüncü test")) return 2;
  if (title.includes("ikinci test")) return 1;
  return null;
}

/** Bölünmüş ünite dersinin parçası ("Ders 2/3"); tek parçalı derste null. */
function lessonPart(node: StepLabelNode): { part: number; parts: number } | null {
  const part = node.sessionMeta?.lessonPart;
  const parts = node.sessionMeta?.lessonParts;
  if (typeof part !== "number" || typeof parts !== "number") return null;
  if (!(parts > 1) || !(part >= 1) || part > parts) return null;
  return { part: Math.floor(part), parts: Math.floor(parts) };
}

/**
 * Adımın ait olduğu konu bloğu; sınav finali ve tarihli adımlarda null (orada sıra numarası verilmez). Yolun
 * bölümleriyle aynı kural (`buildPathSections`): konu adı, yoksa konu kimliği.
 */
function topicGroupKey(node: StepLabelNode): string | null {
  const meta = node.sessionMeta ?? null;
  if (inFinalSection(node.kind as PlanNodeKind, meta)) return null;
  if (isInterludeMeta(meta)) return null;
  const title = meta?.topicTitle?.trim().toLocaleLowerCase("tr-TR");
  if (title) return `title:${title}`;
  const id = meta?.topicId?.trim();
  return id ? `id:${id}` : null;
}

function ordinalTitle(kind: string, ordinal: number): string {
  if (ordinal <= 1) return baseTitle(kind);
  if (kind === "quiz") return ordinal === 2 ? FOLLOW_UP_QUIZ_LABEL : `${FOLLOW_UP_QUIZ_LABEL} ${ordinal - 1}`;
  if (kind === "lesson") return `Ders ${ordinal}`;
  return `${baseTitle(kind)} ${ordinal}`;
}

function sameStep(a: StepLabelNode, b: StepLabelNode): boolean {
  if (a === b) return true;
  return Boolean(a.id && b.id && a.id === b.id);
}

/**
 * Adımın tür etiketi. `siblings` hazırlığın bütün adımlarıdır (adımın kendisi dahil); verilmezse yalnız adımın
 * kendi kaydı okunur (test varyantı, ders parçası).
 */
export function pathStepLabel(node: StepLabelNode, siblings: readonly StepLabelNode[] = []): string {
  // K5 Ekspres mod: ekspres düğüm kendi adını taşır ve konunun ders/test sırasına girmez (konunun asıl dersi yine "Giriş
  // Dersi", asıl testi yine "Konu testi"). Yalnız işaretli düğümde; işaretsiz yolda etiketler bugünkü gibi.
  const express = expressStepLabel(node.kind, node.sessionMeta);
  if (express) return express;
  const part = node.kind === "lesson" ? lessonPart(node) : null;
  if (part) return `Ders ${part.part}/${part.parts}`;
  const key = topicGroupKey(node);
  const same = key && siblings.length
    ? siblings
        .filter((item) => item.kind === node.kind && !expressStepLabel(item.kind, item.sessionMeta) && topicGroupKey(item) === key)
        .map((item, index) => ({ item, index }))
        .sort((a, b) => (a.item.sortOrder ?? 0) - (b.item.sortOrder ?? 0) || a.index - b.index)
    : [];
  const at = same.findIndex(({ item }) => sameStep(item, node));
  // Kardeşler biliniyorsa sıra onlardan: konu bloğunda iki adım asla aynı adı taşımaz (uyarlamalı yolun eklediği ya
  // da kaldırdığı test de sayılır). Bilinmiyorsa kayıttaki test sırası, o da yoksa türün adı.
  if (at >= 0) return ordinalTitle(node.kind, at + 1);
  const variant = node.kind === "quiz" ? storedQuizVariant(node) : null;
  if (variant != null) return ordinalTitle("quiz", variant + 1);
  return baseTitle(node.kind);
}

/** Bütün adımların etiketi, kimlikle (yol bir kez hesaplar). Kimliği olmayan adım atlanır. */
export function pathStepLabels(nodes: readonly StepLabelNode[]): Map<string, string> {
  const labels = new Map<string, string>();
  for (const node of nodes) {
    if (node.id) labels.set(node.id, pathStepLabel(node, nodes));
  }
  return labels;
}

/** Etiket türün sabit adından farklı mı (adım sayfası yalnız ayırt edici adı başlığa yazar). */
export function isDistinctStepLabel(kind: string, label: string): boolean {
  return label.trim() !== baseTitle(kind);
}

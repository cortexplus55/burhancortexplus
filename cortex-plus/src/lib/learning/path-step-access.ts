import { CREDIT_COSTS, FEATURE_ESTIMATES, creditLabel, estimateLabel, type FeatureKey } from "@/lib/credits/config";
import type { PlanNodeKind } from "@/lib/learning/exam-prep-plan";

/*
  Sıralı ders yolu: "Aç ({X} Kredi) / Atla (0 Kredi)" (3 Aralık 2026, Burhan'ın Merkezi Kredi kararı).

  Yolda yalnız ETKİN adım (sırayla ilk bitmemiş ve atlanmamış adım) açılır ya da atlanır. İlerideki adımlar kilitli kalır
  ama kredi etiketi şeffaftır ("Konu Testi · 4 Kredi"); önceki adım Aç ya da Atla ile geçilince açılır. Atlanan adım
  ("Atlandı") soluk görünür ve sonradan `Aç ({X} Kredi)` ile açılır; açılmış ya da tamamlanmış adım ("Açıldı · 0 Kredi")
  sınırsız kez 0 Kredi açılır. "Öğrenci kendi düğümünü açar" (27 Ekim 2026) bilerek kalktı: ileri atlama yok.

  Saf ve istemcide de çalışır: sunucu (rota, düğüm sayfası) ve yol ekranı aynı kararı okur. SQL karşılığı
  `skip_exam_prep_node` / `complete_exam_prep_node` (göç 20261203121000).
*/

/** Geçilmiş adım: bitti ya da 0 Kredi ile atlandı. Sıradaki adım ilk geçilmemiş adımdır. */
export function isPassedStatus(status: string | null | undefined): boolean {
  return status === "done" || status === "skipped";
}

export function isSkippedStatus(status: string | null | undefined): boolean {
  return status === "skipped";
}

type PathRef = { id: string; status: string | null | undefined; sortOrder: number };

/** Yolun etkin adımı: sırayla ilk geçilmemiş (bitmemiş ve atlanmamış) adım; gizli adım sayılmaz. */
export function activePathNode<T extends PathRef>(nodes: readonly T[]): T | null {
  return (
    [...nodes]
      .filter((node) => node.status !== "hidden" && !isPassedStatus(node.status))
      .sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0] ?? null
  );
}

/**
 * Adımın yoldaki durumu:
 * - `active`: sıradaki adım; Aç ya da Atla.
 * - `opened`: tamamlanmış; "Açıldı · 0 Kredi", kayıtlı içerik yeniden açılır.
 * - `skipped`: 0 Kredi ile atlandı; "Atlandı", sonradan `Aç ({X} Kredi)`.
 * - `open`: eski "kendi düğümünü aç" kaydıyla açılmış (etkin adımın ilerisinde `ready`); açılır, yeni açılmaz.
 * - `locked`: sırası gelmedi; önceki adım geçilince açılır.
 */
export type PathStepAccess = "active" | "opened" | "skipped" | "open" | "locked" | "hidden";

export function pathStepAccess(node: { id: string; status: string | null | undefined }, activeId: string | null): PathStepAccess {
  if (node.status === "hidden") return "hidden";
  if (node.status === "done") return "opened";
  if (node.status === "skipped") return "skipped";
  if (node.id === activeId) return "active";
  if (node.status === "ready") return "open";
  return "locked";
}

/** Açılabilir mi (sunucu ve ekran aynı karar): kilitli adım yalnız etkin adımsa; gizli adım hiç. */
export function mayOpenPathStep(node: { id: string; status: string | null | undefined }, activeId: string | null): boolean {
  const access = pathStepAccess(node, activeId);
  return access !== "locked" && access !== "hidden";
}

/**
 * Adım türünün tarifesi (`config.ts`, tek kaynak). Düello / Soru-Cevap / odaklı pratik / son kontrol / zayıf nokta 4
 * (practice_set), kartlarla tekrar 3 (spaced_review); "Hazırsın" ekranı kayıtlardan kurulur (0 Kredi).
 */
const STEP_FEATURE: Readonly<Record<PlanNodeKind, FeatureKey | null>> = {
  lesson: "lesson",
  quiz: "quiz",
  true_false: "true_false",
  flashcards: "flashcards",
  spaced: "spaced_review",
  podcast: "podcast",
  oral: "oral_exam",
  qa: "practice_set",
  gaps: "practice_set",
  focused: "practice_set",
  final_check: "practice_set",
  written_exam: "written_exam",
  readiness: null,
};

export function stepCreditFeature(kind: string): FeatureKey | null {
  return Object.prototype.hasOwnProperty.call(STEP_FEATURE, kind) ? STEP_FEATURE[kind as PlanNodeKind] : null;
}

/** Adımı açmanın kredisi (`CREDIT_COSTS`); tarifesi olmayan adım 0. */
export function stepCreditCost(kind: string): number {
  const feature = stepCreditFeature(kind);
  return feature ? CREDIT_COSTS[feature] : 0;
}

/** Uzun adım (podcast, yazılı deneme, video): kalıcı arka plan işi; sayfadan ayrılınca iptal olmaz. */
export function stepIsLong(kind: string): boolean {
  const feature = stepCreditFeature(kind);
  return Boolean(feature && FEATURE_ESTIMATES[feature]?.pace === "long");
}

/** "Ort. ~10–15 sn"; tahmini yoksa null. */
export function stepEstimateLabel(kind: string): string | null {
  const feature = stepCreditFeature(kind);
  return feature ? estimateLabel(feature) : null;
}

export const PATH_STEP_COPY = {
  skip: "Atla (0 Kredi)",
  skipped: "Atlandı",
  opened: "Açıldı · 0 Kredi",
  reopen: "Aç (0 Kredi)",
  locked: "Önceki adım Aç ya da Atla ile geçilince açılır.",
  skippedNote: "Bu adımı atladın. İstediğin zaman açabilirsin; tamamlanmış sayılmaz.",
  skipFailed: "Adım atlanamadı. Bir kez daha dene.",
  skipDone: "Adım atlandı · 0 Kredi. Sıradaki adım açıldı.",
} as const;

/**
 * Öğrencinin şimdi basınca harcayacağı kredi (P2, 12 Aralık 2026; tek kaynak). Açılmış adımın kaydı 0 Kredi ile açılır;
 * hazırlık sayfasındaki düğme ve yoldaki "Sıradaki" satırı aynı sayıyı buradan yazar ("Devam et (0 Kredi)" yanında
 * "4 Kredi" yazıyordu).
 */
export function stepChargeNow(kind: string, opened = false): number {
  return opened ? 0 : stepCreditCost(kind);
}

/** `Aç (5 Kredi)`; açılmış adım ya da kredisiz adım `Aç (0 Kredi)`. */
export function openStepLabel(kind: string, opened = false): string {
  return `Aç (${creditLabel(stepChargeNow(kind, opened))})`;
}

/** Kilitli adımın şeffaf etiketi: "Konu Testi · 4 Kredi". */
export function stepCreditChip(title: string, kind: string): string {
  return `${title} · ${creditLabel(stepCreditCost(kind))}`;
}

/** Yetersiz Kredi penceresinin olayı (pencereyi A5 yazar ve dinler). */
export const INSUFFICIENT_CREDITS_EVENT = "cp:insufficient-credits";

export type InsufficientCreditsDetail = { required: number; available: number | null; deficit: number | null };

/** 402 gövdesinden pencere ayrıntısı; sunucu bakiyeyi yazmadıysa adımın tarifesi ve bilinmeyen bakiye. */
export function insufficientCreditsDetail(
  body: { required?: unknown; available?: unknown; deficit?: unknown } | null | undefined,
  fallbackRequired: number,
): InsufficientCreditsDetail {
  const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  const required = num(body?.required) ?? fallbackRequired;
  const available = num(body?.available);
  const deficit = num(body?.deficit) ?? (available !== null ? Math.max(0, required - available) : null);
  return { required, available, deficit };
}

/** 402'nin kodu yetersiz kredi mi (merkezi kredi `INSUFFICIENT_CREDITS`; eski `insufficient_credits` da). */
export function isInsufficientCreditsCode(code: unknown): boolean {
  return code === "INSUFFICIENT_CREDITS" || code === "insufficient_credits";
}

/** Pencereyi aç: mevcut ekran kaybolmaz, yalnız olay yayınlanır. Tarayıcı dışında hiçbir şey yapmaz. */
export function announceInsufficientCredits(detail: InsufficientCreditsDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<InsufficientCreditsDetail>(INSUFFICIENT_CREDITS_EVENT, { detail }));
}

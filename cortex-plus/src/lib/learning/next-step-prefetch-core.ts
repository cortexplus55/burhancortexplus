/*
  Hazırlık Motoru Aşama 5 (17 Aralık 2026): bir sonraki adımı önden üretmenin sabitleri ve düğüm işareti. Saf dosya
  (sunucu modülü içe aktarmaz): açılış yolu yalnız düğümün işaretine bakar, başka açılışa sorgu eklenmez.
*/

export const NEXT_STEP_PREFETCH_FLAG = "prep_engine_prefetch";

/** Düğümün `session_meta` işareti: "kuyrukta" (iş henüz koşmadı) ya da `true` (yazım istendi). */
export const NEXT_STEP_PREFETCH_META = "nextStepPrefetch";
export const NEXT_STEP_QUEUED = "queued";

/** Öğrenci başına İstanbul gününde en çok önden üretim. */
export const NEXT_STEP_DAILY_LIMIT = 6;

/** Önden üretilen türler: ders, konu testi, doğru/yanlış, kartlar. Podcast ve video yok. */
export const NEXT_STEP_KINDS: ReadonlySet<string> = new Set(["lesson", "quiz", "true_false", "flashcards"]);

/** Yazım sürerken açılan test/kart/doğru-yanlış hazır olmasını en çok bu kadar bekler (aynı adım iki kez yazılmasın). */
export const NEXT_STEP_READY_WAIT_MS = 45_000;

function metaValue(meta: unknown): unknown {
  return meta && typeof meta === "object" && !Array.isArray(meta) ? (meta as Record<string, unknown>)[NEXT_STEP_PREFETCH_META] : undefined;
}

/** Yazımı istenmiş düğüm (önden yazım satırına bakılır). */
export function isNextStepPrefetchNode(meta: unknown): boolean {
  return metaValue(meta) === true;
}

/** Kuyruğa yazılmış ama işi henüz koşmamış düğüm (açılışta iş iptal edilir). */
export function isNextStepQueuedNode(meta: unknown): boolean {
  return metaValue(meta) === NEXT_STEP_QUEUED;
}

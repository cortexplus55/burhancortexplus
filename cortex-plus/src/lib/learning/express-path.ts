/**
 * K5 Ekspres mod (18 Aralık 2026): eklenecek ekspres düğümün yolda yeri. Saf; yalnız ekspres uç çağırır.
 *
 * Yer, etkin adımın bulunduğu ardışık bölümün başı (yolun bölümleriyle aynı anahtar: `pathSectionKeys`). Etkin adımın
 * hemen önüne eklemek, etkin adım bir konu bloğunun ortasındaysa (dersi bitmiş, testi sırada) o konunun bölümünü ikiye
 * bölüyordu; sınav finali bölümündeyse bitmiş final adımlarını son bölümden koparıyordu. Bölümün etkin adımdan önceki
 * düğümleri hep geçilmiş olduğundan yeni düğüm yine ilk geçilmemiş adımdır: sıralı yolun etkin adımı, açık.
 * Ardışık ekspres düğümler kendi bölümünde birleşir (`EXPRESS_SECTION_TITLE`).
 */
import { pathSectionKeys, type PathSectionNode } from "@/lib/learning/path-sections";
import { activePathNode } from "@/lib/learning/path-step-access";

export type ExpressPathNode = {
  id: string;
  kind: string;
  status: string;
  sortOrder: number;
  dayIndex: number;
  sessionMeta?: PathSectionNode["sessionMeta"];
};

/**
 * `afterSort`: `exam_path_insert_after` yeni düğümü `afterSort + 1`'e koyar ve sonrasını kaydırır. `dayIndex`: etkin
 * adımın günü (ekspres adım bugün yapılır). Etkin adım yoksa (yol bitti) yolun sonu.
 */
export function expressInsertPlace(nodes: readonly ExpressPathNode[]): { afterSort: number; dayIndex: number | null } {
  const ordered = [...nodes].sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const active = activePathNode(ordered);
  if (!active) {
    const last = ordered[ordered.length - 1] ?? null;
    return { afterSort: last?.sortOrder ?? 0, dayIndex: last?.dayIndex ?? null };
  }
  const keys = pathSectionKeys(ordered);
  const at = ordered.findIndex((node) => node.id === active.id);
  let head = at;
  while (head > 0 && keys[head - 1]!.key === keys[at]!.key) head -= 1;
  const before = ordered[head - 1];
  return {
    afterSort: before ? before.sortOrder : ordered[head]!.sortOrder - 1,
    dayIndex: active.dayIndex,
  };
}

/**
 * Hazırlık sayfasının sekmeleri (29 Kasım 2026). "Çalışma Yolu" varsayılan; resmî müfredat hazırlığında ünite
 * analizi ve kişisel program kendi sekmelerinde (önce yolun üstünde birkaç ekran yer kaplıyordu).
 *
 * Sekme içindeki bir bileşen (sunucudan gelen düğüm) başka sekmeye geçmek isterse olay yayar; sayfa dinler.
 */
export type PrepView = "yol" | "program" | "analiz" | "ilerleme";

export const PREP_VIEW_EVENT = "cp:prep-view";

export const PREP_VIEW_LABEL: Record<PrepView, { full: string }> = {
  yol: { full: "Çalışma Yolu" },
  program: { full: "Kişisel Program" },
  analiz: { full: "Analiz & Pekiştirme" },
  ilerleme: { full: "İlerleme" },
};

export function requestPrepView(view: PrepView): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<PrepView>(PREP_VIEW_EVENT, { detail: view }));
}

export function isPrepView(value: unknown): value is PrepView {
  return value === "yol" || value === "program" || value === "analiz" || value === "ilerleme";
}

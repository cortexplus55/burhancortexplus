import { LIBRARY_PATHS } from "@/components/parity/student-shell-nav";

/**
 * Soru çubuğunun kabuktan çizildiği sayfalar (11 Aralık 2026, ürün sahibinin kararı: "Sor çubuğu tüm sekmelerde").
 * Ana ekran (`/ogretmen`) listede yok: orada çubuğu ana ekranın kendisi çizer ve sohbet başlayınca kaldırır.
 *
 * Yalnız sekmelerin kendi sayfaları; alt sayfalar (kurulum sihirbazı, resmî kurulum, ders, test, sözlü …) kendi
 * sabit eylem çubuklarını taşır ve listede yok. Sınavlar sekmesinde liste, "Sınav hazırlıklarım" ve hazırlık ekranı;
 * Stüdyo; Kütüphane'nin sayfaları (`LIBRARY_PATHS`).
 */

const EXAMS_ROOT = "/deneme-sinavlari";
/** Sınavlar sekmesinde hazırlık kimliği olmayan tek bölümlü yollar. */
const EXAMS_RESERVED = new Set(["ara", "mufredat", "okulum", "olustur", "resmi"]);
const EXACT = new Set<string>([EXAMS_ROOT, `${EXAMS_ROOT}/hazirliklarim`, "/araclar", ...LIBRARY_PATHS]);

export function askBarOnPath(pathname: string | null | undefined): boolean {
  const path = (pathname ?? "").split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (EXACT.has(path)) return true;
  const prep = /^\/deneme-sinavlari\/([^/]+)$/.exec(path);
  return Boolean(prep && !EXAMS_RESERVED.has(prep[1]));
}
